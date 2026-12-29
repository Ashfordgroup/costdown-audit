// Three-Way Match Check, calculation core. Browser only, no data leaves page.
// payableGoods = receivedQty * poUnitPrice
// invoiceGoods = invoiceQty * invoiceUnitPrice
// qtyBeyondReceived = max(invoiceQty - receivedQty, 0)
// qtyBeyondValue = qtyBeyondReceived * invoiceUnitPrice
// priceVarianceOnReceived = (invoiceUnitPrice - poUnitPrice) * min(invoiceQty, receivedQty)
// goodsOverbill = max(invoiceGoods - payableGoods, 0)
// totalInvoice = invoiceGoods + extraCharges
// safeToPay = payableGoods  (extra charges are flagged, not added, until agreed)
// amountToHold = max(totalInvoice - safeToPay, 0)
function isNum(v){return typeof v==="number"&&Number.isFinite(v)}
export function validateMatchInputs(input){
 const e=[]; const {poQty,poPrice,receivedQty,invoiceQty,invoicePrice,extraCharges=0}=input??{};
 if(!isNum(poQty)||!Number.isInteger(poQty)||poQty<=0)e.push("Purchase order quantity must be a whole number above 0.");
 if(!isNum(poPrice)||poPrice<=0)e.push("Purchase order unit price must be more than $0.");
 if(!isNum(receivedQty)||!Number.isInteger(receivedQty)||receivedQty<0)e.push("Quantity received and accepted must be a whole number of 0 or more.");
 if(isNum(poQty)&&isNum(receivedQty)&&receivedQty>poQty)e.push("Quantity received cannot exceed the purchase order quantity in this single-line check. Split over-deliveries onto their own line.");
 if(!isNum(invoiceQty)||!Number.isInteger(invoiceQty)||invoiceQty<0)e.push("Invoice quantity must be a whole number of 0 or more.");
 if(!isNum(invoicePrice)||invoicePrice<0)e.push("Invoice unit price must be $0 or more.");
 if(!isNum(extraCharges)||extraCharges<0)e.push("Extra charges billed must be $0 or more.");
 return e;
}
export function calculateMatch(input){
 const errors=validateMatchInputs(input); if(errors.length)return{ok:false,errors};
 const {poQty,poPrice,receivedQty,invoiceQty,invoicePrice,extraCharges=0}=input;
 const poValue=poQty*poPrice;
 const payableGoods=receivedQty*poPrice;
 const invoiceGoods=invoiceQty*invoicePrice;
 const qtyBeyondReceived=Math.max(invoiceQty-receivedQty,0);
 const qtyBeyondValue=qtyBeyondReceived*invoicePrice;
 const billedWithinReceived=Math.min(invoiceQty,receivedQty);
 const priceVarianceOnReceived=(invoicePrice-poPrice)*billedWithinReceived;
 const goodsOverbill=Math.max(invoiceGoods-payableGoods,0);
 const totalInvoice=invoiceGoods+extraCharges;
 const safeToPay=payableGoods;
 const amountToHold=Math.max(totalInvoice-safeToPay,0);
 const shortQty=Math.max(poQty-receivedQty,0);
 const shortValueAtPo=shortQty*poPrice;
 const flags=[];
 if(qtyBeyondReceived>0)flags.push("Invoice bills for more units than the receiving record shows accepted.");
 if(priceVarianceOnReceived>0)flags.push("Invoice unit price is above the purchase order price on units that did arrive.");
 if(priceVarianceOnReceived<0)flags.push("Invoice unit price is below the purchase order price. Pay the lower billed price on this invoice and fix the order record so the next invoice does not drift back up.");
 if(extraCharges>0)flags.push("Extra charges are billed. This check does not add them to the amount safe to pay. Pay them only if the purchase order or a signed agreement covers them.");
 if(shortQty>0)flags.push("The delivery is short against the order. The short quantity is still owed, or the order line should be closed short in writing.");
 if(invoiceQty===0)flags.push("Invoice quantity is 0. There is nothing to pay on this line.");
 let reading;
 if(amountToHold===0&&extraCharges===0&&shortQty===0)reading="The three records agree on these numbers: quantity billed does not pass quantity received, and the billed price matches the order price. This line is clear to pay at the invoice amount, subject to your normal approval.";
 else if(amountToHold===0&&extraCharges===0)reading="The billed amount matches what arrived at the order price. The open point is the short delivery, not the invoice amount.";
 else reading="Hold the difference shown, not the whole invoice, unless your policy says otherwise. Pay the amount safe to pay, then resolve each flagged gap with a corrected invoice, a receiving correction, or a written price change. Keep the hold reason on the invoice record so a duplicate payment cannot slip in later.";
 return {ok:true,poValue,payableGoods,invoiceGoods,qtyBeyondReceived,qtyBeyondValue,priceVarianceOnReceived,goodsOverbill,totalInvoice,safeToPay,amountToHold,shortQty,shortValueAtPo,flags,reading};
}
