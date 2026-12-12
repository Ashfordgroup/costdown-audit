/* First Report Finder — core logic. Browser global + Node CommonJS, no dependencies, no network.
   It ranks ERP reports from symptoms the user selects. It does not score a company,
   estimate savings, or collect data. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.FirstReport = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var SIZES = {
    small: "Small manufacturer — owner-led, or one buyer wearing many hats",
    medium: "Medium manufacturer — purchasing team, an ERP, multiple categories or sites"
  };
  var ERPS = {
    "business-central": "Microsoft Dynamics 365 Business Central",
    kinetic: "Epicor Kinetic",
    other: "Another ERP, or spreadsheets"
  };

  /* Tie priority is only a deterministic order for equal symptom evidence:
     work that can stop production or is already on paper comes before slower sourcing work. */
  var REPORTS = [
    {
      id: "overdue-pos", tie: 1, title: "Orders still open past their date",
      why: "Late purchase orders can turn into expediting and premium freight while the original order is still sitting open.",
      reports: {
        "business-central": "Open purchase orders, sorted by expected receipt date, oldest first.",
        kinetic: "Open PO / supplier delivery performance view, sorted by due date, oldest first (names vary by version and customisation).",
        other: "Your open purchase-order list, sorted by promised or expected receipt date, oldest first."
      },
      lookFor: "Every line past its expected date, starting with lines tied to production or a customer order.",
      steps: ["Minutes 0–5: run the list and remove lines already received but not closed.",
              "Minutes 5–20: mark each remaining line production-critical, stock, or unclear.",
              "Minutes 20–30: ask each supplier for a new confirmed date in writing, or escalate the line."],
      sizeNotes: {
        small: "Small-business read: responsiveness matters most. A short list the owner or sole buyer can clear beats a perfect report nobody chases.",
        medium: "Medium-company read: split the list by buyer, site, and category so ownership is visible instead of shared by everyone."
      }
    },
    {
      id: "price-variance", tie: 2, title: "Price paid vs. price agreed",
      why: "An invoice above the purchase-order price is already on paper, so it can be checked without a market opinion.",
      reports: {
        "business-central": "Purchases by Vendor and Purchases by Item (Power BI Purchases app), compared against open purchase orders.",
        kinetic: "Open purchase order lines compared against AP invoice lines for the same part and supplier (report names vary by version and customisation).",
        other: "AP invoice lines compared with purchase-order lines for the same part, supplier, and unit of measure."
      },
      lookFor: "Any part where the invoiced unit price differs from the PO unit price. Investigate the largest total differences first, not the largest percentages.",
      steps: ["Minutes 0–10: pull the last 90 days and match part, supplier, and unit of measure.",
              "Minutes 10–20: sort by total difference and discard freight, tax, and unit-conversion noise.",
              "Minutes 20–30: take the top five to the PO and invoice before contacting anyone."],
      sizeNotes: {
        small: "Small-business read: five documented lines are enough for a direct supplier conversation; do not build a new approval system first.",
        medium: "Medium-company read: group repeat differences by buyer, site, and category to see whether this is one supplier or a control gap."
      }
    },
    {
      id: "split-spend", tie: 3, title: "What you bought, from whom, in one view",
      why: "The same part bought from several suppliers can hide both a price spread and the volume that should support a negotiation.",
      reports: {
        "business-central": "Purchases Decomposition (Power BI report), broken down by item category, vendor, and period.",
        kinetic: "Purchase history by part and supplier over the same period.",
        other: "Purchase history grouped by part, then supplier, with quantity and unit price for one period."
      },
      lookFor: "One part with more than one active supplier and a price spread between them. Volumes and lead times may explain it, so treat the spread as a question.",
      steps: ["Minutes 0–10: pull twelve months for one category, not the whole company.",
              "Minutes 10–20: list parts with more than one active supplier and check units of measure.",
              "Minutes 20–30: pick the largest combined-spend part and write down volume, lead time, and qualification limits."],
      sizeNotes: {
        small: "Small-business read: keep a responsive backup where downtime would hurt; consolidation is not automatically the right answer.",
        medium: "Medium-company read: check sites and buyers separately before combining them, so a local service need is not erased by a company total."
      }
    },
    {
      id: "repeat-freight", tie: 4, title: "Freight paid twice for the same need",
      why: "Repeated small orders can carry repeated freight or item charges even when each unit price looks reasonable.",
      reports: {
        "business-central": "Purchases by Vendor filtered to a short period, read by order count as well as amount.",
        kinetic: "Purchase history by supplier and week, read by order count as well as amount.",
        other: "Purchase orders grouped by supplier and week, with freight and other item charges shown separately."
      },
      lookFor: "Suppliers with many small orders and repeated freight or item charges. Count the charges before judging the prices.",
      steps: ["Minutes 0–10: pull the last 90 days and count orders per supplier per week.",
              "Minutes 10–20: separate planned releases from emergency and forgotten-item orders.",
              "Minutes 20–30: choose one supplier and set a simple order day or minimum-basket rule to test."],
      sizeNotes: {
        small: "Small-business read: one order day and a visible needs list are usually enough; cash tied up in over-ordering can cost more than the freight.",
        medium: "Medium-company read: compare sites and buyers, then check whether ERP reorder settings are creating the small orders."
      }
    },
    {
      id: "missed-discounts", tie: 5, title: "Discounts agreed but never taken",
      why: "Terms already agreed with a supplier may be missed when invoices follow a default payment schedule.",
      reports: {
        "business-central": "Inventory Vendor Purchases, which shows discount amount by vendor and item, compared with the terms on the vendor card.",
        kinetic: "Vendor terms compared against AP payment history for the same supplier.",
        other: "Vendor payment terms compared with AP payment history and discounts actually taken."
      },
      lookFor: "Any supplier whose terms promise a discount the payment history does not show. Check cash timing before deciding to pay earlier.",
      steps: ["Minutes 0–10: list suppliers whose terms include an early-payment or volume discount.",
              "Minutes 10–20: compare those terms with discounts shown in payment history.",
              "Minutes 20–30: agree with whoever pays invoices which terms are worth taking and which are not."],
      sizeNotes: {
        small: "Small-business read: cash comes first. An early-payment discount is only useful if taking it does not strain payroll or materials.",
        medium: "Medium-company read: this is a purchasing-and-finance control, so name who owns terms, approval timing, and the payment run."
      }
    },
    {
      id: "slow-stock", tie: 6, title: "Stock that has not moved",
      why: "Parts bought to be safe can sit on a shelf while the cash that bought them is needed somewhere else.",
      reports: {
        "business-central": "Inventory Vendor Purchases (report 714) for what came in, read alongside item inventory and last-movement dates.",
        kinetic: "Inventory movement / slow-moving stock reporting by part and last transaction date.",
        other: "Inventory on hand by part, with last movement date, quantity, and cost."
      },
      lookFor: "Items with quantity on hand and no movement in 12 months, valued at cost and decided item by item.",
      steps: ["Minutes 0–10: pull items with stock and no movement in 12 months.",
              "Minutes 10–20: remove spares and long-lead parts kept deliberately, and mark why.",
              "Minutes 20–30: decide the top items by value: keep, return, sell, use elsewhere, or scrap."],
      sizeNotes: {
        small: "Small-business read: start with cash value and shelf space, but protect the odd spare that keeps a key machine running.",
        medium: "Medium-company read: check other sites before disposing of anything; one plant's dead stock may be another plant's shortage."
      }
    },
    {
      id: "single-source", tie: 7, title: "One supplier holding a whole category",
      why: "A category with no recent comparison gives the buyer no current evidence that the price and terms are still fair.",
      reports: {
        "business-central": "Purchases Decomposition filtered to one item category, with vendors ranked by amount.",
        kinetic: "Purchase history filtered to one category, with suppliers ranked by amount.",
        other: "Purchase history for one category, with suppliers ranked by spend and last quote date added by hand."
      },
      lookFor: "Categories where one supplier holds effectively all of the spend and the last competing quote is more than a year old.",
      steps: ["Minutes 0–10: rank suppliers inside one category for the last twelve months.",
              "Minutes 10–20: add the last comparison-quote date and any qualification or tooling limit.",
              "Minutes 20–30: choose one part family for a comparison quote; a quote is evidence, not a decision to switch."],
      sizeNotes: {
        small: "Small-business read: protect responsiveness and know-how. The goal is a current comparison, not churning a supplier who rescues the business.",
        medium: "Medium-company read: use category and site volume together, then record qualification, capacity, and supplier-development limits."
      }
    }
  ];

  var SYMPTOMS = [
    { id: "invoice-surprises", label: "Invoices do not always match the PO or quoted price",
      weights: { "price-variance": 5, "missed-discounts": 1 } },
    { id: "many-suppliers", label: "The same or similar parts come from several suppliers",
      weights: { "split-spend": 5, "repeat-freight": 2 } },
    { id: "shelves-full", label: "Shelves hold stock nobody has touched in a long time",
      weights: { "slow-stock": 5, "split-spend": 1 } },
    { id: "late-orders", label: "We expedite orders or find purchase orders already past due",
      weights: { "overdue-pos": 5, "repeat-freight": 2 } },
    { id: "many-small-orders", label: "Small orders and freight charges keep repeating",
      weights: { "repeat-freight": 5, "split-spend": 2 } },
    { id: "terms-unchecked", label: "Nobody has checked discounts and payment terms lately",
      weights: { "missed-discounts": 5, "price-variance": 1 } },
    { id: "no-recent-quotes", label: "Whole categories have not had a comparison quote in over a year",
      weights: { "single-source": 5, "price-variance": 1 } },
    { id: "cash-tight", label: "Cash is tight, so the first check has to be close to the money",
      weights: { "missed-discounts": 3, "slow-stock": 2, "repeat-freight": 1 } },
    { id: "many-buyers", label: "Several people or sites buy the same categories",
      weights: { "split-spend": 3, "price-variance": 2, "single-source": 1 } }
  ];

  /* Size only reorders reports the selected symptoms already raised.
     It never invents a report from company size alone. */
  var SIZE_BONUS = {
    small: { "missed-discounts": 2, "slow-stock": 1, "repeat-freight": 1, "overdue-pos": 1 },
    medium: { "price-variance": 2, "split-spend": 2, "single-source": 1, "overdue-pos": 1 }
  };

  function byId(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function recommend(input) {
    input = input || {};
    if (!SIZES[input.size]) return { error: "Choose small or medium manufacturer." };
    if (!ERPS[input.erp]) return { error: "Choose Business Central, Kinetic, or another system." };
    if (!Array.isArray(input.symptoms) || input.symptoms.length === 0) {
      return { error: "Choose at least one symptom you recognise." };
    }
    var seen = {}, selected = [], i, symptom;
    for (i = 0; i < input.symptoms.length; i++) {
      symptom = byId(SYMPTOMS, input.symptoms[i]);
      if (!symptom) return { error: "Unknown symptom: " + String(input.symptoms[i]) };
      if (!seen[symptom.id]) { seen[symptom.id] = 1; selected.push(symptom); }
    }

    var base = {};
    selected.forEach(function (s) {
      Object.keys(s.weights).forEach(function (id) { base[id] = (base[id] || 0) + s.weights[id]; });
    });

    var ranked = REPORTS.filter(function (r) { return base[r.id] > 0; }).map(function (r) {
      var bonus = SIZE_BONUS[input.size][r.id] || 0;
      return {
        id: r.id, title: r.title, why: r.why, report: r.reports[input.erp],
        lookFor: r.lookFor, steps: r.steps.slice(), sizeNote: r.sizeNotes[input.size],
        symptomScore: base[r.id], sizeBonus: bonus, score: base[r.id] + bonus, tie: r.tie,
        matchedSymptoms: selected.filter(function (s) { return s.weights[r.id] > 0; })
                                 .map(function (s) { return s.label; })
      };
    }).sort(function (a, b) { return b.score - a.score || a.tie - b.tie; });

    return {
      size: input.size, sizeLabel: SIZES[input.size], erp: input.erp, erpLabel: ERPS[input.erp],
      symptoms: selected.map(function (s) { return s.id; }),
      first: ranked[0] || null, runnerUp: ranked[1] || null, ranked: ranked
    };
  }

  return { SIZES: SIZES, ERPS: ERPS, REPORTS: REPORTS, SYMPTOMS: SYMPTOMS,
           SIZE_BONUS: SIZE_BONUS, recommend: recommend };
});
