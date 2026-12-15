// Prepaid-and-Add Freight Check, calculation core.
// Runs in the reader's browser. No data leaves the page.
//
// Definitions (kept plain on purpose):
//   expected per shipment   = carrier cost + agreed handling fee
//   unexplained per shipment = freight charged - expected
//   markup over carrier      = freight charged - carrier cost (before any
//                              handling fee is allowed for)
// A positive unexplained amount is a reason to ask for the carrier invoice
// or a written quote. It is not proof of wrongdoing. Accessorials, carrier
// minimums, fuel surcharges, and handling you agreed to can all explain it.

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function validateFreightInputs(input) {
  const errors = [];
  const { charged, carrierCost, shipmentsPerYear, handlingFee = 0, goodsValue = 0 } = input ?? {};

  if (!isFiniteNumber(charged) || charged < 0) {
    errors.push("Freight charged per shipment must be a number of $0 or more.");
  }
  if (!isFiniteNumber(carrierCost) || carrierCost <= 0) {
    errors.push("Carrier cost per shipment must be more than $0, or the percentages mean nothing.");
  }
  if (!isFiniteNumber(shipmentsPerYear) || !Number.isInteger(shipmentsPerYear) || shipmentsPerYear < 1) {
    errors.push("Shipments per year must be a whole number of 1 or more.");
  }
  if (!isFiniteNumber(handlingFee) || handlingFee < 0) {
    errors.push("Agreed handling fee must be a number of $0 or more. Leave it at $0 if you never agreed to one.");
  }
  if (!isFiniteNumber(goodsValue) || goodsValue < 0) {
    errors.push("Goods value per shipment must be $0 or more. Leave it blank if you don't want that figure.");
  }
  return errors;
}

export function calculateFreight(input) {
  const errors = validateFreightInputs(input);
  if (errors.length) return { ok: false, errors };

  const { charged, carrierCost, shipmentsPerYear, handlingFee = 0, goodsValue = 0 } = input;

  const expectedPerShipment = carrierCost + handlingFee;
  const unexplainedPerShipment = charged - expectedPerShipment;
  const markupOverCarrier = charged - carrierCost;
  const markupPctOverCarrier = (markupOverCarrier / carrierCost) * 100;
  const unexplainedPctOfCarrier = (unexplainedPerShipment / carrierCost) * 100;
  const annualUnexplained = unexplainedPerShipment * shipmentsPerYear;
  const annualCharged = charged * shipmentsPerYear;
  const annualExpected = expectedPerShipment * shipmentsPerYear;
  const freightPctOfGoods = goodsValue > 0 ? (charged / goodsValue) * 100 : null;
  const unexplainedPctOfGoods = goodsValue > 0 ? (unexplainedPerShipment / goodsValue) * 100 : null;
  // How many shipments at this rate before the unexplained amount reaches
  // $1,000. Null when there is nothing unexplained to add up.
  const shipmentsToThousand =
    unexplainedPerShipment > 0 ? Math.ceil(1000 / unexplainedPerShipment) : null;

  let reading;
  if (unexplainedPerShipment > 0) {
    reading =
      "There's an amount here your numbers don't explain yet. Ask for the carrier invoice " +
      "for one shipment, or a written freight quote with a not-to-exceed figure on the next " +
      "purchase order. Accessorials, a carrier minimum, a fuel surcharge, or handling you " +
      "agreed to may account for all of it.";
  } else if (unexplainedPerShipment < 0) {
    reading =
      "You were charged less than the carrier cost plus handling you entered. That can happen " +
      "with a supplier's contract rate, a consolidated shipment, or a quote that isn't really " +
      "comparable. Check that the carrier figure matches the same lane, weight, class, and " +
      "service before you draw any conclusion.";
  } else {
    reading =
      "The charge matches the carrier cost plus the handling fee you entered, to the cent. " +
      "Keep the carrier invoice or quote on file and recheck when the lane or weight changes.";
  }

  return {
    ok: true,
    expectedPerShipment,
    unexplainedPerShipment,
    markupOverCarrier,
    markupPctOverCarrier,
    unexplainedPctOfCarrier,
    annualUnexplained,
    annualCharged,
    annualExpected,
    freightPctOfGoods,
    unexplainedPctOfGoods,
    shipmentsToThousand,
    reading,
  };
}
