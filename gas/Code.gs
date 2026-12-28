/**
 * KK SMART HUTANG - Google Apps Script backend
 * Ganti SPREADSHEET_ID dengan ID spreadsheet milik Anda.
 */
const SPREADSHEET_ID = "GANTI_DENGAN_ID_GOOGLE_SPREADSHEET";
const SHEETS = {
  PELANGGAN: ["id_pelanggan","nama","telepon","alamat","tanggal_dibuat"],
  HUTANG: ["id_hutang","tanggal","id_pelanggan","keterangan","jumlah_awal","jatuh_tempo","status"],
  PEMBAYARAN: ["id_pembayaran","tanggal","id_hutang","jumlah_bayar","catatan"],
  PENGATURAN: ["kunci","nilai"],
  TITIP_UANG: ["id_saldo","id_pelanggan","tanggal_dibuat","status"],
  MUTASI_SALDO: ["id_transaksi","tanggal","id_pelanggan","jenis","jumlah","keterangan"]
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
    case "addWalletTransaction": return addWalletTransaction_(body.transaction);
    case "updateWalletTransaction": return updateWalletTransaction_(body.transaction);
    case "deleteWalletTransaction": return deleteWalletTransaction_(body.id_transaksi);
    case "addCustomer": return addRow_("PELANGGAN",body.customer,"id_pelanggan");
    case "addDebt": return addDebt_(body.debt);
    case "addPayment": return addPayment_(body.payment);
    case "updatePayment": return updatePayment_(body.payment);
    case "deletePayment": return deletePayment_(body.id_pembayaran);
    case "updateCustomer": return updateRow_("PELANGGAN",body.customer,"id_pelanggan");
    case "updateDebt": return updateDebt_(body.debt);
    case "deleteCustomer": return deleteCustomer_(body.id_pelanggan);
    case "deleteDebt": return deleteDebt_(body.id_hutang);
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
  return {customers:readSheet_(ss.getSheetByName("PELANGGAN")),debts:readSheet_(ss.getSheetByName("HUTANG")),payments:readSheet_(ss.getSheetByName("PEMBAYARAN")),walletAccounts:readSheet_(ss.getSheetByName("TITIP_UANG")),walletTransactions:readSheet_(ss.getSheetByName("MUTASI_SALDO"))};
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


function addWalletTransaction_(transaction) {
  if(!transaction||!transaction.id_transaksi||!transaction.id_pelanggan||!["SETOR","TARIK"].includes(transaction.jenis)||!(Number(transaction.jumlah)>0)) throw new Error("Data transaksi titipan tidak valid.");
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const ss=db_(),customers=ss.getSheetByName("PELANGGAN"),accounts=ss.getSheetByName("TITIP_UANG"),ledger=ss.getSheetByName("MUTASI_SALDO");
    if(!findById_(customers,"id_pelanggan",transaction.id_pelanggan)) throw new Error("Pelanggan tidak ditemukan.");
    if(findById_(ledger,"id_transaksi",transaction.id_transaksi)) throw new Error("ID transaksi titipan duplikat.");
    const rows=readSheet_(ledger).filter(t=>String(t.id_pelanggan)===String(transaction.id_pelanggan));
    const balance=rows.reduce((sum,t)=>sum+(t.jenis==="SETOR"?1:-1)*Number(t.jumlah||0),0);
    if(transaction.jenis==="TARIK"&&Number(transaction.jumlah)>balance) throw new Error("Penarikan melebihi saldo titipan yang tersedia.");
    if(!findById_(accounts,"id_pelanggan",transaction.id_pelanggan)) {
      accounts.appendRow([ "SAL-"+String(transaction.id_pelanggan), transaction.id_pelanggan, transaction.tanggal, "AKTIF" ]);
    }
    ledger.appendRow(SHEETS.MUTASI_SALDO.map(h=>transaction[h]===undefined?"":transaction[h]));
    return {id:transaction.id_transaksi,balance:balance+(transaction.jenis==="SETOR"?1:-1)*Number(transaction.jumlah)};
  } finally {lock.releaseLock();}
}

function updateWalletTransaction_(t){
 if(!t||!t.id_transaksi||!t.id_pelanggan||!["SETOR","TARIK"].includes(t.jenis)||!(Number(t.jumlah)>0))throw new Error("Data transaksi titipan tidak valid.");
 const lock=LockService.getScriptLock();lock.waitLock(10000);
 try{const sh=db_().getSheetByName("MUTASI_SALDO"),row=findRowNumber_(sh,"id_transaksi",t.id_transaksi);if(!row)throw new Error("Transaksi titipan tidak ditemukan.");
 const others=readSheet_(sh).filter(x=>String(x.id_pelanggan)===String(t.id_pelanggan)&&String(x.id_transaksi)!==String(t.id_transaksi));
 const balance=others.reduce((a,x)=>a+(x.jenis==="SETOR"?1:-1)*Number(x.jumlah||0),0)+(t.jenis==="SETOR"?1:-1)*Number(t.jumlah);
 if(balance<0)throw new Error("Perubahan membuat saldo titipan menjadi minus.");
 sh.getRange(row,1,1,SHEETS.MUTASI_SALDO.length).setValues([SHEETS.MUTASI_SALDO.map(h=>t[h]===undefined?"":t[h])]);return {id:t.id_transaksi,balance};
 }finally{lock.releaseLock();}}
function deleteWalletTransaction_(id){
 const lock=LockService.getScriptLock();lock.waitLock(10000);
 try{const sh=db_().getSheetByName("MUTASI_SALDO"),row=findRowNumber_(sh,"id_transaksi",id);if(!row)throw new Error("Transaksi titipan tidak ditemukan.");
 const all=readSheet_(sh),t=all.find(x=>String(x.id_transaksi)===String(id));
 const balance=all.filter(x=>String(x.id_pelanggan)===String(t.id_pelanggan)&&String(x.id_transaksi)!==String(id)).reduce((a,x)=>a+(x.jenis==="SETOR"?1:-1)*Number(x.jumlah||0),0);
 if(balance<0)throw new Error("Transaksi tidak dapat dihapus karena saldo titipan akan menjadi minus.");sh.deleteRow(row);return {id,balance};
 }finally{lock.releaseLock();}}

function updatePayment_(payment) {
  if(!payment||!payment.id_pembayaran||!payment.id_hutang||!(Number(payment.jumlah_bayar)>0))throw new Error("Data pembayaran tidak valid.");
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const ss=db_(),debt=findById_(ss.getSheetByName("HUTANG"),"id_hutang",payment.id_hutang);
    if(!debt)throw new Error("Hutang tidak ditemukan.");
    const sh=ss.getSheetByName("PEMBAYARAN"),row=findRowNumber_(sh,"id_pembayaran",payment.id_pembayaran);
    if(!row)throw new Error("Pembayaran tidak ditemukan.");
    const others=readSheet_(sh).filter(p=>String(p.id_hutang)===String(payment.id_hutang)&&String(p.id_pembayaran)!==String(payment.id_pembayaran)).reduce((a,p)=>a+Number(p.jumlah_bayar||0),0);
    const remaining=Number(debt.jumlah_awal)-others;
    if(Number(payment.jumlah_bayar)>remaining)throw new Error("Pembayaran melebihi sisa hutang.");
    sh.getRange(row,1,1,SHEETS.PEMBAYARAN.length).setValues([SHEETS.PEMBAYARAN.map(h=>payment[h]===undefined?"":payment[h])]);
    return {id:payment.id_pembayaran,remaining:remaining-Number(payment.jumlah_bayar)};
  } finally {lock.releaseLock();}
}
function deletePayment_(paymentId) {
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const sh=db_().getSheetByName("PEMBAYARAN"),row=findRowNumber_(sh,"id_pembayaran",paymentId);
    if(!row)throw new Error("Pembayaran tidak ditemukan.");
    sh.deleteRow(row);return {id:paymentId};
  } finally {lock.releaseLock();}
}

function updateRow_(sheetName,obj,idKey) {
  if(!obj||!obj[idKey])throw new Error("Data tidak lengkap.");
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const sh=db_().getSheetByName(sheetName),row=findRowNumber_(sh,idKey,obj[idKey]);
    if(!row)throw new Error("Data tidak ditemukan.");
    sh.getRange(row,1,1,SHEETS[sheetName].length).setValues([SHEETS[sheetName].map(h=>obj[h]===undefined?"":obj[h])]);
    return {id:obj[idKey]};
  } finally {lock.releaseLock();}
}
function updateDebt_(debt) {
  if(!debt||!debt.id_hutang||!debt.id_pelanggan||!(Number(debt.jumlah_awal)>0))throw new Error("Data hutang tidak valid.");
  const ss=db_(),paidSheet=ss.getSheetByName("PEMBAYARAN");
  if(!findById_(ss.getSheetByName("PELANGGAN"),"id_pelanggan",debt.id_pelanggan))throw new Error("Pelanggan tidak ditemukan.");
  const paid=readSheet_(paidSheet).filter(p=>String(p.id_hutang)===String(debt.id_hutang)).reduce((a,p)=>a+Number(p.jumlah_bayar||0),0);
  if(Number(debt.jumlah_awal)<paid)throw new Error("Jumlah hutang tidak boleh lebih kecil dari total pembayaran.");
  return updateRow_("HUTANG",debt,"id_hutang");
}
function deleteCustomer_(customerId) {
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const ss=db_(),debts=readSheet_(ss.getSheetByName("HUTANG"));
    if(debts.some(d=>String(d.id_pelanggan)===String(customerId)))throw new Error("Pelanggan masih memiliki riwayat hutang. Hapus atau selesaikan transaksi terlebih dahulu.");
    const sh=ss.getSheetByName("PELANGGAN"),row=findRowNumber_(sh,"id_pelanggan",customerId);
    if(!row)throw new Error("Pelanggan tidak ditemukan.");
    sh.deleteRow(row);return {id:customerId};
  } finally {lock.releaseLock();}
}
function deleteDebt_(debtId) {
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const ss=db_(),payments=readSheet_(ss.getSheetByName("PEMBAYARAN"));
    if(payments.some(p=>String(p.id_hutang)===String(debtId)))throw new Error("Hutang sudah memiliki pembayaran. Data tidak boleh dihapus agar riwayat pembayaran tetap utuh.");
    const sh=ss.getSheetByName("HUTANG"),row=findRowNumber_(sh,"id_hutang",debtId);
    if(!row)throw new Error("Hutang tidak ditemukan.");
    sh.deleteRow(row);return {id:debtId};
  } finally {lock.releaseLock();}
}
function findRowNumber_(sh,key,value) {
  if(!sh||sh.getLastRow()<2)return 0;
  const data=sh.getDataRange().getValues(),headers=data[0].map(String),col=headers.indexOf(key);
  if(col<0)throw new Error("Kolom "+key+" tidak ditemukan.");
  for(let i=1;i<data.length;i++)if(String(data[i][col])===String(value))return i+1;
  return 0;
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