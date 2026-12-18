module.exports=function tabletQuickBarcode(html){
  function replace(before,after){
    if(html.indexOf(before)<0)throw Error('MHD-Barcode-Quellstelle fehlt: '+before.slice(0,80));
    html=html.replace(before,after);
  }
  replace("if(!missing.length&&!needsBarcode&&!canAddDeposit){mhdQuickDataDrafts.delete(key);return}",
    "if(needsBarcode)card.append(tabletMhdBarcodeControls(a));if(!missing.length&&!canAddDeposit){mhdQuickDataDrafts.delete(key);return}");
  replace("if(needsBarcode)summaryParts.push('Barcode');","");
  var start=html.indexOf(" if(needsBarcode){const barcodeButton=btn('🏷️ Barcode schnell hinzufügen'"),
    end=html.indexOf(" const saveButton=btn('Fehlende Daten speichern'",start);
  if(start<0||end<0||end-start>1000)throw Error('Alter Barcode-Dialog fehlt');
  html=html.slice(0,start)+html.slice(end);
  return html;
};
