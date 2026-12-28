/**
 * KK SMART HUTANG - Google Apps Script backend
 * Ganti SPREADSHEET_ID dengan ID spreadsheet milik Anda.
 */
const SPREADSHEET_ID = "GANTI_DENGAN_ID_GOOGLE_SPREADSHEET";
const SHEETS = {
  PELANGGAN: ["id_pelanggan","nama","telepon","alamat","tanggal_dibuat"],
  HUTANG: ["id_hutang","tanggal","id_pelanggan","keterangan","jumlah_awal","jatuh_tempo","status"],
  PEMBAYARAN: ["id_pembayaran","tanggal","id_hutang","jumlah_bayar","catatan"],
  PENGATURAN: ["kunci","nilai"]
};

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.callback) {
    const callback = String(p.callback);
    if (!/^[A-Za-z_$][0-9A-Za-z_$]*$/.test(callback)) {
      return ContentService.createTextOutput("/* callback tidak valid */")
        .setMimeType(ContentService.MimeType.JAVASCRIPT);
    }
    let result;
    try {
      const payload = p.payload ? JSON.parse(p.payload) : {};
      result = {success:true, ...route_({action:p.action, ...(payload || {})})};
    } catch (err) {
      result = {success:false, message:err.message || String(err)};
    }
    return ContentService.createTextOutput(callback + "(" + JSON.stringify(result) + ");")
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return json_({success:true,app:"KK SMART HUTANG",message:"API aktif. Gunakan JSONP dari aplikasi."});
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    return json_({success:true,...route_(body)});
  } catch (err) {
    return json_({success:false,message:err.message || String(err)});
  }
}
function route_(body) {
  switch(body.action) {
    case "getAll": return getAll_();
    case "addCustomer": return addRow_("PELANGGAN",body.customer,"id_pelanggan");
    case "addDebt": return addDebt_(body.debt);
    case "addPayment": return addPayment_(body.payment);
    default: throw new Error("Aksi tidak dikenal.");
  }
}
function db_() {
  if (!SPREADSHEET_ID || SPREADSHEET_ID.indexOf("GANTI_") === 0) throw new Error("Atur SPREADSHEET_ID pada Code.gs terlebih dahulu.");
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}
function setupDatabase() {
  const ss=db_();
  Object.keys(SHEETS).forEach(name=>{
    let sh=ss.getSheetByName(name);
    if(!sh)sh=ss.insertSheet(name);
    if(sh.getLastRow()===0)sh.appendRow(SHEETS[name]);
    else {
      const current=sh.getRange(1,1,1,Math.max(sh.getLastColumn(),1)).getValues()[0];
      if(current.join("|")!==SHEETS[name].join("|"))throw new Error("Header sheet "+name+" tidak sesuai.");
    }
  });
}
function getAll_() {
  const ss=db_();
  return {customers:readSheet_(ss.getSheetByName("PELANGGAN")),debts:readSheet_(ss.getSheetByName("HUTANG")),payments:readSheet_(ss.getSheetByName("PEMBAYARAN"))};
}
function readSheet_(sh) {
  if(!sh)throw new Error("Sheet belum dibuat. Jalankan setupDatabase terlebih dahulu.");
  const values=sh.getDataRange().getValues();
  if(values.length<2)return [];
  const headers=values.shift().map(String);
  return values.filter(row=>row.some(v=>v!=="")).map(row=>{
    const obj={};
    headers.forEach((h,i)=>{const v=row[i];obj[h]=v instanceof Date?Utilities.formatDate(v,Session.getScriptTimeZone(),"yyyy-MM-dd"):v;});
    return obj;
  });
}
function addRow_(sheetName,obj,idKey) {
  if(!obj||!obj[idKey])throw new Error("Data tidak lengkap.");
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const sh=db_().getSheetByName(sheetName);
    if(!sh)throw new Error("Sheet "+sheetName+" belum tersedia.");
    if(findById_(sh,idKey,obj[idKey]))throw new Error("ID duplikat.");
    sh.appendRow(SHEETS[sheetName].map(h=>obj[h]===undefined?"":obj[h]));
    return {id:obj[idKey]};
  } finally {lock.releaseLock();}
}
function addDebt_(debt) {
  if(!debt||!debt.id_hutang||!debt.id_pelanggan||!(Number(debt.jumlah_awal)>0))throw new Error("Data hutang tidak valid.");
  if(!findById_(db_().getSheetByName("PELANGGAN"),"id_pelanggan",debt.id_pelanggan))throw new Error("Pelanggan tidak ditemukan.");
  return addRow_("HUTANG",debt,"id_hutang");
}
function addPayment_(payment) {
  if(!payment||!payment.id_pembayaran||!payment.id_hutang||!(Number(payment.jumlah_bayar)>0))throw new Error("Data pembayaran tidak valid.");
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const ss=db_(),debtSheet=ss.getSheetByName("HUTANG"),paySheet=ss.getSheetByName("PEMBAYARAN");
    const debt=findById_(debtSheet,"id_hutang",payment.id_hutang);
    if(!debt)throw new Error("Hutang tidak ditemukan.");
    if(findById_(paySheet,"id_pembayaran",payment.id_pembayaran))throw new Error("ID pembayaran duplikat.");
    const paid=readSheet_(paySheet).filter(p=>String(p.id_hutang)===String(payment.id_hutang)).reduce((a,p)=>a+Number(p.jumlah_bayar||0),0);
    const remaining=Number(debt.jumlah_awal)-paid;
    if(Number(payment.jumlah_bayar)>remaining)throw new Error("Pembayaran melebihi sisa hutang.");
    paySheet.appendRow(SHEETS.PEMBAYARAN.map(h=>payment[h]===undefined?"":payment[h]));
    return {id:payment.id_pembayaran,remaining:remaining-Number(payment.jumlah_bayar)};
  } finally {lock.releaseLock();}
}
function findById_(sh,key,value) {
  if(!sh||sh.getLastRow()<2)return null;
  const data=sh.getDataRange().getValues(),headers=data[0].map(String),idCol=headers.indexOf(key);
  if(idCol<0)throw new Error("Kolom "+key+" tidak ditemukan.");
  for(let i=1;i<data.length;i++)if(String(data[i][idCol])===String(value)){
    const obj={};headers.forEach((h,j)=>obj[h]=data[i][j]);return obj;
  }
  return null;
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}