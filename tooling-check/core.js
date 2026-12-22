// Tooling Amortization Check, calculation core. Browser only, no data leaves page.
// recovered = perPartCharge * partsShipped
// totalToRecover = totalToolCost - upfrontPaid
// remaining = totalToRecover - recovered
// overRecovery = max(-remaining, 0)
function isNum(v){return typeof v==="number"&&Number.isFinite(v)}
export function validateToolingInputs(input){
 const e=[]; const {totalCost,upfront=0,perPart,partsShipped,capParts=0}=input??{};
 if(!isNum(totalCost)||totalCost<=0)e.push("Total tooling cost must be more than $0.");
 if(!isNum(upfront)||upfront<0)e.push("Upfront paid must be $0 or more.");
 if(isNum(totalCost)&&isNum(upfront)&&upfront>totalCost)e.push("Upfront paid cannot exceed total tooling cost.");
 if(!isNum(perPart)||perPart<=0)e.push("Per-part tooling charge must be more than $0.");
 if(!isNum(partsShipped)||!Number.isInteger(partsShipped)||partsShipped<0)e.push("Parts shipped must be a whole number of 0 or more.");
 if(!isNum(capParts)||!Number.isInteger(capParts)||capParts<0)e.push("Agreed amortization quantity must be a whole number of 0 or more. Leave 0 if none was agreed.");
 return e;
}
export function calculateTooling(input){
 const errors=validateToolingInputs(input); if(errors.length)return{ok:false,errors};
 const {totalCost,upfront=0,perPart,partsShipped,capParts=0}=input;
 const totalToRecover=totalCost-upfront;
 const recovered=perPart*partsShipped;
 const remaining=totalToRecover-recovered;
 const overRecovery=remaining<0?-remaining:0;
 const pctRecovered=totalToRecover>0?(recovered/totalToRecover)*100:100;
 const partsRemaining=remaining>0?Math.ceil(remaining/perPart):0;
 const beyondCap=capParts>0?Math.max(partsShipped-capParts,0):0;
 const expectedAtCap=capParts>0?perPart*capParts:null;
 let reading;
 if(overRecovery>0)reading="The per-part charge has recovered more than the tooling cost left after your upfront payment. Check whether the charge was supposed to stop at full recovery or at the agreed quantity, and ask for a written accounting before paying more tooling in the piece price.";
 else if(remaining===0)reading="The tooling is exactly recovered on these numbers. Confirm the per-part tooling charge stops now and get the ownership and transfer terms in writing.";
 else reading="There is still an unrecovered balance on these numbers. That balance, not a new quote for the whole tool, is the starting point for a buy-out discussion if your agreement uses a remaining-balance formula.";
 return {ok:true,totalToRecover,recovered,remaining,overRecovery,pctRecovered,partsRemaining,beyondCap,expectedAtCap,reading};
}
