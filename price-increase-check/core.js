(function(root,factory){if(typeof module==="object"&&module.exports)module.exports=factory();else root.PriceIncreaseCheck=factory();})(typeof self!=="undefined"?self:this,function(){
"use strict";
function finite(n,label){n=Number(n);if(!Number.isFinite(n))throw new Error(label+" must be a number.");return n;}
function calculate(input){
 var price=finite(input.price,"Current price"),requestedPct=finite(input.requestedPct,"Requested increase"),volume=finite(input.volume,"Annual volume");
 if(price<=0)throw new Error("Current price must be above zero.");
 if(volume<0)throw new Error("Annual volume cannot be negative.");
 var drivers=input.drivers||[],shareTotal=0,supportedPct=0,rows=[];
 drivers.forEach(function(d,i){
   var share=finite(d.share,"Driver "+(i+1)+" share"),change=finite(d.change,"Driver "+(i+1)+" change");
   if(share<0||share>100)throw new Error("Each cost-driver share must be from 0 to 100%.");
   shareTotal+=share;var contribution=share*change/100;supportedPct+=contribution;
   rows.push({name:String(d.name||"Driver "+(i+1)),share:share,change:change,contribution:contribution});
 });
 if(shareTotal>100.000001)throw new Error("Cost-driver shares add up to more than 100%.");
 var requestedPrice=price*(1+requestedPct/100),supportedPrice=price*(1+supportedPct/100);
 return {shareTotal:shareTotal,unchangedShare:100-shareTotal,supportedPct:supportedPct,requestedPct:requestedPct,gapPct:requestedPct-supportedPct,requestedPrice:requestedPrice,supportedPrice:supportedPrice,annualRequestedIncrease:(requestedPrice-price)*volume,annualSupportedIncrease:(supportedPrice-price)*volume,annualGap:(requestedPrice-supportedPrice)*volume,rows:rows};
}
return {calculate:calculate};
});
