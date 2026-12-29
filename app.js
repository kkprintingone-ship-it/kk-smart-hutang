/* KK SMART HUTANG - frontend starter */
const $ = (id) => document.getElementById(id);
const state = { apiUrl: localStorage.getItem("kksh_api_url") || "", customers: [], debts: [], payments: [], walletAccounts: [], walletTransactions: [], view: "dashboard" };
const rupiah = (n) => new Intl.NumberFormat("id-ID", {style:"currency",currency:"IDR",maximumFractionDigits:0}).format(Number(n)||0);
const today = () => new Date().toISOString().slice(0,10);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const id = (prefix) => prefix + "-" + Date.now().toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2,6).toUpperCase();

function navigate(view){
  state.view=view;
  document.querySelectorAll(".view").forEach(el=>el.classList.add("hidden"));
  $(view+"View")?.classList.remove("hidden");
  document.querySelectorAll(".nav-link").forEach(el=>el.classList.toggle("active",el.dataset.view===view));
  $("pageTitle").textContent=({dashboard:"Dashboard",customers:"Pelanggan",debts:"Data Hutang",payments:"Pembayaran",wallet:"Titip Uang",reports:"Laporan",settings:"Pengaturan"})[view]||"Dashboard";
  $("sidebar").classList.remove("open");
}
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.view)));
document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.go)));
$("menuButton").addEventListener("click",()=>$("sidebar").classList.toggle("open"));

function openForm(title, fields, onSave){
  $("dialogTitle").textContent=title; $("formError").textContent="";
  $("dialogFields").innerHTML=fields.map(f=>`<label>${esc(f.label)}${f.options?'<select name="'+esc(f.name)+'" required>'+f.options.map(o=>'<option value="'+esc(o.value)+'">'+esc(o.label)+'</option>').join('')+'</select>':'<input name="'+esc(f.name)+'" type="'+(f.type||"text")+'" '+(f.required===false?'':'required')+' '+(f.placeholder?'placeholder="'+esc(f.placeholder)+'"':'')+' '+(f.min!==undefined?'min="'+f.min+'"':'')+' '+(f.step?'step="'+f.step+'"':'')+' value="'+esc(f.value??"")+'">'} </label>`).join("");
  $("formDialog").showModal();
  $("dataForm").onsubmit=async e=>{
    if(e.submitter?.value==="cancel")return;
    e.preventDefault();
    const data=Object.fromEntries(new FormData($("dataForm")).entries());
    const submit=e.submitter;
    if(submit){submit.disabled=true;submit.textContent="Menyimpan...";}
    try{await onSave(data);$("formDialog").close();}
    catch(err){$("formError").textContent=err.message||"Tidak dapat menyimpan data.";}
    finally{if(submit){submit.disabled=false;submit.textContent="Simpan";}}
  };
}

function api(action, payload={}){
  if(!state.apiUrl) return Promise.reject(new Error("URL Google Apps Script belum diatur. Buka Pengaturan."));
  return new Promise((resolve,reject)=>{
    const callback="kksh_jsonp_"+Date.now()+"_"+Math.random().toString(36).slice(2);
    const script=document.createElement("script");
    let timer=setTimeout(()=>finish(new Error("Waktu koneksi habis. Periksa URL Web App dan deployment Apps Script.")),25000);
    function finish(error,data){
      clearTimeout(timer);
      try{delete window[callback];}catch(_){window[callback]=undefined;}
      script.remove();
      if(error)reject(error);else if(data&&data.success===false)reject(new Error(data.message||"Permintaan gagal."));else resolve(data||{});
    }
    window[callback]=(data)=>finish(null,data);
    script.onerror=()=>finish(new Error("Gagal memuat respons Google Apps Script. Periksa URL dan izin deployment."));
    const params=new URLSearchParams({action,payload:JSON.stringify(payload),callback});
    script.src=state.apiUrl+(state.apiUrl.includes("?")?"&":"?")+params.toString();
    document.head.appendChild(script);
  });
}
async function refresh(){
  if(!state.apiUrl){render();return;}
  try{
    const data=await api("getAll");
    state.customers=data.customers||[];state.debts=data.debts||[];state.payments=data.payments||[];state.walletAccounts=data.walletAccounts||[];state.walletTransactions=data.walletTransactions||[];
    $("connectionText").textContent="Terhubung ke Google Sheets";$("connectionDot").parentElement.classList.add("connected");
  }catch(err){$("connectionText").textContent="Koneksi gagal";$("connectionDot").parentElement.classList.remove("connected");$("settingsMessage").textContent=err.message;}
  render();
}
function paymentTotal(debtId){return state.payments.filter(p=>p.id_hutang===debtId).reduce((a,p)=>a+Number(p.jumlah_bayar||0),0);}
function debtBalance(d){return Math.max(0,Number(d.jumlah_awal||0)-paymentTotal(d.id_hutang));}
function debtStatus(d){
  const balance=debtBalance(d);
  if(balance===0)return "LUNAS";
  if(d.jatuh_tempo && d.jatuh_tempo<today())return "JATUH TEMPO";
  if(paymentTotal(d.id_hutang)>0)return "CICILAN";
  return "BELUM BAYAR";
}
function pill(status){return '<span class="status '+status.toLowerCase().replaceAll(" ","-")+'">'+esc(status)+'</span>';}

function showDebtDetail(customerId){
 const customer=state.customers.find(c=>String(c.id_pelanggan)===String(customerId));
 if(!customer)return;
 const debts=state.debts.filter(d=>String(d.id_pelanggan)===String(customerId)).slice().reverse();
 const total=debts.reduce((sum,d)=>sum+Number(d.jumlah_awal||0),0);
 const paid=debts.reduce((sum,d)=>sum+paymentTotal(d.id_hutang),0);
 const outstanding=debts.reduce((sum,d)=>sum+debtBalance(d),0);
 $("debtDetailTitle").textContent="Riwayat Hutang — "+customer.nama;
 $("debtDetailInfo").innerHTML=[
  ["Pelanggan",customer.nama],["Telepon",customer.telepon||"-"],["Jumlah transaksi hutang",String(debts.length)],["Total hutang",rupiah(total)],["Total dibayar",rupiah(paid)],["Total sisa hutang",rupiah(outstanding)]
 ].map(([k,v])=>'<div class="wallet-detail-meta"><span>'+esc(k)+'</span><b>'+esc(v)+'</b></div>').join("");
 $("debtDetailRows").innerHTML=debts.map(d=>{
  const payments=state.payments.filter(p=>String(p.id_hutang)===String(d.id_hutang));
  return '<tr class="debt-detail-main"><td>'+esc(walletDate(d.tanggal))+'</td><td><b>'+esc(d.keterangan||"Hutang")+'</b><br>'+pill(debtStatus(d))+'</td><td>'+rupiah(d.jumlah_awal)+'</td><td>'+rupiah(debtBalance(d))+'</td></tr>'+
   payments.map(p=>'<tr class="debt-detail-payment"><td>'+esc(walletDate(p.tanggal))+'</td><td>↳ Pembayaran'+(p.catatan?' — '+esc(p.catatan):"")+'</td><td>'+rupiah(p.jumlah_bayar)+'</td><td>-</td></tr>').join("");
 }).join("")||'<tr><td colspan="4" class="empty">Belum ada data hutang.</td></tr>';
 $("debtDetailDialog").showModal();
}
function openReceipt(title, rows, amountLabel, amount, footer){
 const w=window.open("about:blank","_blank","width=420,height=700");
 if(!w){alert("Izinkan pop-up browser untuk mencetak nota.");return;}
 const lines=rows.map(([k,v])=>'<div class="line"><span>'+esc(k)+'</span><b>'+esc(v)+'</b></div>').join("");
 w.document.write('<!doctype html><html lang="id"><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>@page{size:80mm auto;margin:5mm}body{font-family:Arial,sans-serif;color:#172338;width:70mm;margin:0 auto;font-size:11px}.brand{text-align:center;border-bottom:1px dashed #777;padding-bottom:10px}.brand h2{font-size:17px;margin:0}.brand p{font-size:10px;margin:4px 0}.heading{text-align:center;font-weight:bold;margin:14px 0}.line{display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px dashed #ddd}.line span{color:#555}.amount{text-align:center;font-size:20px;font-weight:bold;margin:16px 0 5px}.thanks{text-align:center;border-top:1px dashed #777;margin-top:16px;padding-top:10px;font-size:10px}@media screen{body{padding:15px}}</style></head><body><div class="brand"><h2>KK PRINTING</h2><p>& STATIONERY</p><p>Sahabat cetak & ATK</p></div><div class="heading">'+esc(title)+'</div>'+lines+'<div class="amount">'+esc(amount)+'</div><div style="text-align:center">'+esc(amountLabel)+'</div><div class="thanks">'+esc(footer||"Terima kasih")+'<br>Simpan nota ini sebagai bukti transaksi.</div><script>window.onload=()=>window.print();<\/script></body></html>');
 w.document.close();
}
function printDebtReceipt(debtId){
 const d=state.debts.find(x=>String(x.id_hutang)===String(debtId));if(!d)return;
 const c=state.customers.find(x=>String(x.id_pelanggan)===String(d.id_pelanggan));
 openReceipt("NOTA HUTANG", [["No. Hutang",d.id_hutang],["Tanggal",walletDate(d.tanggal)],["Pelanggan",c?.nama||"-"],["Telepon",c?.telepon||"-"],["Keterangan",d.keterangan||"-"],["Jatuh tempo",d.jatuh_tempo?walletDate(d.jatuh_tempo):"-"],["Total hutang",rupiah(d.jumlah_awal)],["Sudah dibayar",rupiah(paymentTotal(d.id_hutang))],["Sisa hutang",rupiah(debtBalance(d))],["Status",debtStatus(d)]], "TOTAL HUTANG", rupiah(d.jumlah_awal), "Mohon simpan nota ini.");
}
function printPaymentReceipt(paymentId){
 const p=state.payments.find(x=>String(x.id_pembayaran)===String(paymentId));if(!p)return;
 const d=state.debts.find(x=>String(x.id_hutang)===String(p.id_hutang));
 const c=state.customers.find(x=>String(x.id_pelanggan)===String(d?.id_pelanggan));
 const paidBefore=state.payments.filter(x=>String(x.id_hutang)===String(p.id_hutang)&&String(x.id_pembayaran)!==String(p.id_pembayaran)).reduce((sum,x)=>sum+Number(x.jumlah_bayar||0),0);
 openReceipt("BUKTI PEMBAYARAN", [["No. Pembayaran",p.id_pembayaran],["No. Hutang",p.id_hutang],["Tanggal bayar",walletDate(p.tanggal)],["Pelanggan",c?.nama||"-"],["Keterangan hutang",d?.keterangan||"-"],["Total hutang",rupiah(d?.jumlah_awal)],["Pembayaran diterima",rupiah(p.jumlah_bayar)],["Total terbayar",rupiah(paidBefore+Number(p.jumlah_bayar||0))],["Sisa hutang",rupiah(Math.max(0,Number(d?.jumlah_awal||0)-paidBefore-Number(p.jumlah_bayar||0)))],["Catatan",p.catatan||"-"]], "DIBAYARKAN", rupiah(p.jumlah_bayar), "Terima kasih atas pembayaran Anda.");
}
function walletBalance(customerId){
 return state.walletTransactions.filter(t=>String(t.id_pelanggan)===String(customerId)).reduce((sum,t)=>sum+(t.jenis==="SETOR"?1:-1)*Number(t.jumlah||0),0);
}
function walletDate(value){
 const d=new Date(String(value||"").includes("T")?value:String(value||"")+"T00:00:00");
 return Number.isNaN(d.getTime())?String(value||"-"):new Intl.DateTimeFormat("id-ID",{day:"2-digit",month:"2-digit",year:"numeric"}).format(d);
}
function showWalletDetail(customerId){
 const customer=state.customers.find(c=>String(c.id_pelanggan)===String(customerId));
 if(!customer)return;
 const transactions=state.walletTransactions.filter(t=>String(t.id_pelanggan)===String(customerId)).slice().reverse();
 $("walletDetailTitle").textContent="Detail Titipan — "+customer.nama;
 $("walletDetailInfo").innerHTML='<div class="wallet-detail-meta"><span>Telepon</span><b>'+esc(customer.telepon||"-")+'</b></div><div class="wallet-detail-meta"><span>Saldo saat ini</span><b>'+rupiah(walletBalance(customerId))+'</b></div>';
 $("walletDetailRows").innerHTML=transactions.map(t=>'<tr><td>'+esc(walletDate(t.tanggal))+'</td><td>'+pill(t.jenis)+'</td><td>'+rupiah(t.jumlah)+'</td><td>'+esc(t.keterangan||"-")+'</td><td><button class="btn light row-action" data-edit-wallet="'+esc(t.id_transaksi)+'">Edit</button> <button class="btn danger row-action" data-delete-wallet="'+esc(t.id_transaksi)+'">Hapus</button></td></tr>').join("")||'<tr><td colspan="5" class="empty">Belum ada transaksi.</td></tr>';
 $("walletDetailDialog").showModal();
}
function renderWallet(){
 const q=($("walletSearch")?.value||"").toLowerCase();
 const active=state.walletAccounts.filter(a=>walletBalance(a.id_pelanggan)>0 || state.walletTransactions.some(t=>String(t.id_pelanggan)===String(a.id_pelanggan)));
 $("walletTotal").textContent=rupiah(state.walletTransactions.reduce((sum,t)=>sum+(t.jenis==="SETOR"?1:-1)*Number(t.jumlah||0),0));
 $("walletCustomerCount").textContent=active.length;
 $("walletTransactionCount").textContent=state.walletTransactions.length;
 $("walletAccounts").innerHTML=active.filter(a=>{const c=state.customers.find(x=>String(x.id_pelanggan)===String(a.id_pelanggan));return (c?.nama||"").toLowerCase().includes(q);}).map(a=>{const c=state.customers.find(x=>String(x.id_pelanggan)===String(a.id_pelanggan));return '<tr><td><button class="wallet-name" data-wallet-detail="'+esc(a.id_pelanggan)+'">'+esc(c?.nama||"Pelanggan tidak ditemukan")+'</button></td><td>'+esc(c?.telepon||"-")+'</td><td><b>'+rupiah(walletBalance(a.id_pelanggan))+'</b></td></tr>';}).join("")||'<tr><td colspan="3" class="empty">Belum ada saldo titipan.</td></tr>';
 $("walletTransactions").innerHTML=state.walletTransactions.slice().reverse().map(t=>{const c=state.customers.find(x=>String(x.id_pelanggan)===String(t.id_pelanggan));return '<tr><td>'+esc(walletDate(t.tanggal))+'</td><td>'+esc(c?.nama||"-")+'</td><td>'+pill(t.jenis)+'</td><td>'+rupiah(t.jumlah)+'</td><td>'+esc(t.keterangan||"-")+'</td><td><button class="btn light row-action" data-edit-wallet="'+esc(t.id_transaksi)+'">Edit</button> <button class="btn danger row-action" data-delete-wallet="'+esc(t.id_transaksi)+'">Hapus</button></td></tr>';}).join("")||'<tr><td colspan="6" class="empty">Belum ada transaksi.</td></tr>';
}

function render(){
  const total=state.debts.reduce((a,d)=>a+Number(d.jumlah_awal||0),0);
  const paid=state.payments.reduce((a,p)=>a+Number(p.jumlah_bayar||0),0);
  $("totalDebt").textContent=rupiah(total);$("totalPaid").textContent=rupiah(paid);
  $("totalOutstanding").textContent=rupiah(state.debts.reduce((a,d)=>a+debtBalance(d),0));
  $("customerCount").textContent=state.customers.length;
  $("recentDebts").innerHTML=state.debts.slice().reverse().slice(0,8).map(d=>{const c=state.customers.find(x=>x.id_pelanggan===d.id_pelanggan);return '<tr><td>'+esc(d.tanggal)+'</td><td><button class="wallet-name" data-detail-customer-debt="'+esc(d.id_pelanggan)+'">'+esc(c?.nama||"-")+'</button></td><td>'+esc(d.keterangan)+'</td><td>'+rupiah(d.jumlah_awal)+'</td><td>'+rupiah(debtBalance(d))+'</td><td>'+pill(debtStatus(d))+'</td></tr>';}).join("")||'<tr><td colspan="6" class="empty">Belum ada data hutang.</td></tr>';
  const customerQuery=($("customerSearch")?.value||"").toLowerCase();
  $("customerRows").innerHTML=state.customers.filter(c=>(c.nama+" "+c.telepon).toLowerCase().includes(customerQuery)).map(c=>'<tr><td>'+esc(c.nama)+'</td><td>'+esc(c.telepon)+'</td><td>'+esc(c.alamat)+'</td><td>'+esc(c.tanggal_dibuat)+'</td><td><button class="btn light row-action" data-edit-customer="'+esc(c.id_pelanggan)+'">Edit</button> <button class="btn danger row-action" data-delete-customer="'+esc(c.id_pelanggan)+'">Hapus</button></td></tr>').join("")||'<tr><td colspan="5" class="empty">Belum ada data pelanggan.</td></tr>';
  const q=($("debtSearch")?.value||"").toLowerCase(),filter=$("statusFilter")?.value||"";
  $("debtRows").innerHTML=state.debts.filter(d=>{const c=state.customers.find(x=>x.id_pelanggan===d.id_pelanggan);return ((c?.nama||"")+" "+(d.keterangan||"")).toLowerCase().includes(q)&&(!filter||debtStatus(d)===filter);}).map(d=>{const c=state.customers.find(x=>x.id_pelanggan===d.id_pelanggan);return '<tr><td>'+esc(d.tanggal)+'</td><td><button class="wallet-name" data-detail-customer-debt="'+esc(d.id_pelanggan)+'">'+esc(c?.nama||"-")+'</button></td><td>'+esc(d.keterangan)+'</td><td>'+rupiah(d.jumlah_awal)+'</td><td>'+rupiah(paymentTotal(d.id_hutang))+'</td><td>'+rupiah(debtBalance(d))+'</td><td>'+pill(debtStatus(d))+'</td><td><button class="btn light row-action" data-print-debt="'+esc(d.id_hutang)+'">Nota</button> <button class="btn light row-action" data-detail-debt="'+esc(d.id_hutang)+'">Detail</button> <button class="btn light row-action" data-edit-debt="'+esc(d.id_hutang)+'">Edit</button> <button class="btn danger row-action" data-delete-debt="'+esc(d.id_hutang)+'">Hapus</button></td></tr>';}).join("")||'<tr><td colspan="8" class="empty">Belum ada data hutang.</td></tr>';
  $("paymentRows").innerHTML=state.payments.slice().reverse().map(p=>{const d=state.debts.find(x=>x.id_hutang===p.id_hutang),c=state.customers.find(x=>x.id_pelanggan===d?.id_pelanggan);return '<tr><td>'+esc(p.tanggal)+'</td><td>'+esc(c?.nama||"-")+'</td><td>'+esc(p.id_hutang)+'</td><td>'+rupiah(p.jumlah_bayar)+'</td><td>'+esc(p.catatan)+'</td><td><button class="btn light row-action" data-print-payment="'+esc(p.id_pembayaran)+'">Nota</button> <button class="btn light row-action" data-edit-payment="'+esc(p.id_pembayaran)+'">Edit</button> <button class="btn danger row-action" data-delete-payment="'+esc(p.id_pembayaran)+'">Hapus</button></td></tr>';}).join("")||'<tr><td colspan="6" class="empty">Belum ada pembayaran.</td></tr>';
  renderWallet();
  $("reportDebtCount").textContent=state.debts.length;$("reportPaidCount").textContent=state.debts.filter(d=>debtStatus(d)==="LUNAS").length;$("reportOpenCount").textContent=state.debts.filter(d=>debtStatus(d)!=="LUNAS").length;
  renderReport();
}
$("addCustomer").onclick=()=>openForm("Tambah Pelanggan",[{name:"nama",label:"Nama pelanggan"},{name:"telepon",label:"Nomor telepon",required:false},{name:"alamat",label:"Alamat",required:false}],async d=>{const customer={id_pelanggan:id("PLG"),...d,tanggal_dibuat:today()};await api("addCustomer",{customer});state.customers.push(customer);render();});
function editCustomer(customerId){
 const c=state.customers.find(x=>x.id_pelanggan===customerId);if(!c)return;
 openForm("Edit Pelanggan",[{name:"nama",label:"Nama pelanggan",value:c.nama},{name:"telepon",label:"Nomor telepon",required:false,value:c.telepon},{name:"alamat",label:"Alamat",required:false,value:c.alamat}],async d=>{await api("updateCustomer",{customer:{...c,...d}});Object.assign(c,d);render();});
}
function editDebt(debtId){
 const d=state.debts.find(x=>x.id_hutang===debtId);if(!d)return;
 const paid=paymentTotal(debtId);
 openForm("Edit Hutang",[{name:"id_pelanggan",label:"Pelanggan",options:state.customers.map(c=>({value:c.id_pelanggan,label:c.nama}))},{name:"tanggal",label:"Tanggal",type:"date",value:d.tanggal},{name:"keterangan",label:"Keterangan",value:d.keterangan},{name:"jumlah_awal",label:"Jumlah hutang (Rp)",type:"number",min:Math.max(1,paid),value:d.jumlah_awal},{name:"jatuh_tempo",label:"Jatuh tempo",type:"date",required:false,value:d.jatuh_tempo}],async data=>{data.jumlah_awal=Number(data.jumlah_awal);if(data.jumlah_awal<paid)throw new Error("Jumlah hutang tidak boleh lebih kecil dari pembayaran yang sudah diterima.");const updated={...d,...data};await api("updateDebt",{debt:updated});Object.assign(d,updated);render();});
}
async function deleteCustomer(customerId){
 const c=state.customers.find(x=>x.id_pelanggan===customerId);if(!c)return;
 if(!confirm("Hapus pelanggan "+c.nama+"?"))return;
 try{await api("deleteCustomer",{id_pelanggan:customerId});state.customers=state.customers.filter(x=>x.id_pelanggan!==customerId);render();}
 catch(err){alert(err.message);}
}
async function deleteDebt(debtId){
 const d=state.debts.find(x=>x.id_hutang===debtId);if(!d)return;
 if(!confirm("Hapus transaksi hutang ini? Transaksi yang sudah memiliki pembayaran tidak dapat dihapus."))return;
 try{await api("deleteDebt",{id_hutang:debtId});state.debts=state.debts.filter(x=>x.id_hutang!==debtId);render();}
 catch(err){alert(err.message);}
}
$("customerRows").addEventListener("click",e=>{const edit=e.target.closest("[data-edit-customer]"),del=e.target.closest("[data-delete-customer]");if(edit)editCustomer(edit.dataset.editCustomer);if(del)deleteCustomer(del.dataset.deleteCustomer);});
$("debtRows").addEventListener("click",e=>{const print=e.target.closest("[data-print-debt]"),customerDetail=e.target.closest("[data-detail-customer-debt]"),detail=e.target.closest("[data-detail-debt]"),edit=e.target.closest("[data-edit-debt]"),del=e.target.closest("[data-delete-debt]");if(print)printDebtReceipt(print.dataset.printDebt);if(customerDetail)showDebtDetail(customerDetail.dataset.detailCustomerDebt);if(detail){const d=state.debts.find(x=>x.id_hutang===detail.dataset.detailDebt);if(d)showDebtDetail(d.id_pelanggan);}if(edit)editDebt(edit.dataset.editDebt);if(del)deleteDebt(del.dataset.deleteDebt);});

$("addDebt").onclick=()=>{
 if(!state.customers.length){alert("Tambahkan pelanggan terlebih dahulu.");navigate("customers");return;}
 openForm("Catat Hutang",[{name:"id_pelanggan",label:"Pelanggan",options:state.customers.map(c=>({value:c.id_pelanggan,label:c.nama}))},{name:"tanggal",label:"Tanggal",type:"date",value:today()},{name:"keterangan",label:"Keterangan"},{name:"jumlah_awal",label:"Jumlah hutang (Rp)",type:"number",min:1},{name:"jatuh_tempo",label:"Jatuh tempo",type:"date",required:false}],async d=>{d.jumlah_awal=Number(d.jumlah_awal);const debt={id_hutang:id("HTG"),...d,status:"BELUM BAYAR"};await api("addDebt",{debt});state.debts.push(debt);render();});
};
$("addPayment").onclick=()=>{
 const open=state.debts.filter(d=>debtBalance(d)>0);
 if(!open.length){alert("Tidak ada hutang yang memiliki sisa tagihan.");return;}
 openForm("Catat Pembayaran",[{name:"id_hutang",label:"Pilih hutang",options:open.map(d=>({value:d.id_hutang,label:(state.customers.find(c=>c.id_pelanggan===d.id_pelanggan)?.nama||"Pelanggan")+" — sisa "+rupiah(debtBalance(d))}))},{name:"tanggal",label:"Tanggal bayar",type:"date",value:today()},{name:"jumlah_bayar",label:"Jumlah pembayaran (Rp)",type:"number",min:1},{name:"catatan",label:"Catatan",required:false}],async d=>{d.jumlah_bayar=Number(d.jumlah_bayar);const debt=state.debts.find(x=>x.id_hutang===d.id_hutang);if(d.jumlah_bayar>debtBalance(debt))throw new Error("Pembayaran melebihi sisa hutang.");const payment={id_pembayaran:id("BYR"),...d};await api("addPayment",{payment});state.payments.push(payment);render();});
};
function editPayment(paymentId){
 const p=state.payments.find(x=>x.id_pembayaran===paymentId);if(!p)return;
 const otherPaid=state.payments.filter(x=>x.id_hutang===p.id_hutang&&x.id_pembayaran!==paymentId).reduce((a,x)=>a+Number(x.jumlah_bayar||0),0);
 const debt=state.debts.find(x=>x.id_hutang===p.id_hutang);
 if(!debt){alert("Data hutang untuk pembayaran ini tidak ditemukan.");return;}
 openForm("Edit Pembayaran",[{name:"tanggal",label:"Tanggal bayar",type:"date",value:p.tanggal},{name:"jumlah_bayar",label:"Jumlah pembayaran (Rp)",type:"number",min:1,value:p.jumlah_bayar},{name:"catatan",label:"Catatan",required:false,value:p.catatan}],async data=>{
  data.jumlah_bayar=Number(data.jumlah_bayar);
  const max=Number(debt.jumlah_awal)-otherPaid;
  if(data.jumlah_bayar>max)throw new Error("Jumlah melebihi sisa hutang yang tersedia ("+rupiah(max)+").");
  const updated={...p,...data};await api("updatePayment",{payment:updated});Object.assign(p,updated);render();
 });
}
async function deletePayment(paymentId){
 const p=state.payments.find(x=>x.id_pembayaran===paymentId);if(!p)return;
 if(!confirm("Hapus pembayaran sebesar "+rupiah(p.jumlah_bayar)+"? Sisa hutang akan dihitung ulang."))return;
 try{await api("deletePayment",{id_pembayaran:paymentId});state.payments=state.payments.filter(x=>x.id_pembayaran!==paymentId);render();}
 catch(err){alert(err.message);}
}
$("paymentRows").addEventListener("click",e=>{const print=e.target.closest("[data-print-payment]"),edit=e.target.closest("[data-edit-payment]"),del=e.target.closest("[data-delete-payment]");if(print)printPaymentReceipt(print.dataset.printPayment);if(edit)editPayment(edit.dataset.editPayment);if(del)deletePayment(del.dataset.deletePayment);});
$("walletSearch").addEventListener("input",renderWallet); 
$("depositMoney").onclick=()=>walletTransaction("SETOR"); 
$("withdrawMoney").onclick=()=>walletTransaction("TARIK");

function editWalletTransaction(tid){
 const t=state.walletTransactions.find(x=>String(x.id_transaksi)===String(tid));if(!t)return;
 openForm("Edit Transaksi Titip Uang",[{name:"tanggal",label:"Tanggal",type:"date",value:String(t.tanggal||"").slice(0,10)},{name:"jumlah",label:"Jumlah uang (Rp)",type:"number",min:1,value:t.jumlah},{name:"keterangan",label:"Keterangan",required:false,value:t.keterangan||""}],async d=>{
  d.jumlah=Number(d.jumlah);const balance=walletBalance(t.id_pelanggan)-(t.jenis==="SETOR"?1:-1)*Number(t.jumlah||0)+(t.jenis==="SETOR"?1:-1)*d.jumlah;
  if(balance<0)throw new Error("Perubahan membuat saldo titipan menjadi minus.");
  await api("updateWalletTransaction",{transaction:{...t,...d}});await refresh();
 });
}
async function deleteWalletTransaction(tid){
 const t=state.walletTransactions.find(x=>String(x.id_transaksi)===String(tid));if(!t)return;
 if(!confirm("Hapus transaksi "+t.jenis+" sebesar "+rupiah(t.jumlah)+"? Saldo akan dihitung ulang."))return;
 try{await api("deleteWalletTransaction",{id_transaksi:tid});await refresh();}catch(e){alert(e.message);}
}

function printWalletReceipt(transaction, customer, balance, w){
 const dateValue=String(transaction.tanggal||"");
 const date=dateValue.includes("T")?new Date(dateValue):new Date(dateValue+"T00:00:00");
 const dateText=Number.isNaN(date.getTime())?dateValue:new Intl.DateTimeFormat("id-ID",{dateStyle:"long",timeStyle:dateValue.includes("T")?"short":undefined}).format(date);
 const title=transaction.jenis==="SETOR"?"BUKTI SETOR UANG TITIPAN":"BUKTI PENARIKAN UANG TITIPAN";
 const sign=transaction.jenis==="SETOR"?"+":"−";
 const html=`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${title}</title><style>
 body{font-family:Arial,sans-serif;color:#172338;margin:28px auto;max-width:420px;padding:0 18px}
 .brand{text-align:center;border-bottom:2px dashed #9aa4b2;padding-bottom:14px}.brand h2{margin:0;font-size:20px}.brand p{margin:5px 0;font-size:11px;color:#667085}
 h3{text-align:center;font-size:15px;margin:20px 0}.line{display:flex;justify-content:space-between;gap:14px;padding:8px 0;border-bottom:1px dashed #d5dae2;font-size:12px}.line span:first-child{color:#667085}.amount{text-align:center;font-size:24px;font-weight:800;margin:22px 0 8px}.balance{text-align:center;font-size:13px;margin:12px 0}.thanks{text-align:center;border-top:2px dashed #9aa4b2;margin-top:20px;padding-top:14px;font-size:11px;color:#667085}
 @media print{body{margin:0 auto;padding:8px;max-width:none}@page{size:80mm auto;margin:5mm}}
 </style></head><body><div class="brand"><h2>KK PRINTING &amp; STATIONERY</h2><p>BUKTI TRANSAKSI TITIP UANG</p></div><h3>${title}</h3>
 <div class="line"><span>No. Transaksi</span><b>${esc(transaction.id_transaksi)}</b></div><div class="line"><span>Tanggal</span><b>${esc(dateText)}</b></div><div class="line"><span>Nama pelanggan</span><b>${esc(customer?.nama||"-")}</b></div><div class="line"><span>Jenis transaksi</span><b>${esc(transaction.jenis)}</b></div>
 <div class="amount">${sign} ${rupiah(transaction.jumlah)}</div><div class="line"><span>Keterangan</span><b>${esc(transaction.keterangan||"-")}</b></div><div class="balance">Saldo titipan sekarang<br><b>${rupiah(balance)}</b></div><div class="thanks">Terima kasih telah mempercayakan KK PRINTING &amp; STATIONERY.</div><script>window.onload=()=>window.print();<\/script></body></html>`;
 if(!w){alert("Transaksi tersimpan, tetapi jendela cetak diblokir. Izinkan pop-up untuk mencetak nota.");return;}
 w.document.open();w.document.write(html);w.document.close();
}
async function walletTransaction(kind){
 if(!state.customers.length){alert("Tambahkan pelanggan terlebih dahulu.");navigate("customers");return;}
 const fields=[{name:"id_pelanggan",label:"Pelanggan",options:state.customers.map(c=>({value:c.id_pelanggan,label:c.nama}))},{name:"tanggal",label:"Tanggal",type:"date",value:today()},{name:"jumlah",label:"Jumlah uang (Rp)",type:"number",min:1},{name:"keterangan",label:"Keterangan",required:false}];
 openForm(kind==="SETOR"?"Setor Titip Uang":"Ambil Titip Uang",fields,async d=>{
  d.jumlah=Number(d.jumlah);const current=walletBalance(d.id_pelanggan);
  if(kind==="TARIK"&&d.jumlah>current)throw new Error("Penarikan melebihi saldo titipan ("+rupiah(current)+").");
  const transaction={id_transaksi:id("TPU"),id_pelanggan:d.id_pelanggan,tanggal:d.tanggal,jenis:kind,jumlah:d.jumlah,keterangan:d.keterangan||""};
  const printWindow=window.open("about:blank","_blank","width=480,height=700");
  try{
   await api("addWalletTransaction",{transaction});
   const customer=state.customers.find(c=>c.id_pelanggan===d.id_pelanggan);
   const newBalance=current+(kind==="SETOR"?d.jumlah:-d.jumlah);
   await refresh();
   if(printWindow)printWalletReceipt(transaction,customer,newBalance,printWindow);
   else alert("Transaksi berhasil disimpan. Izinkan pop-up browser untuk mencetak nota.");
  }catch(err){if(printWindow)printWindow.close();throw err;}
 });
} 

function reportFilteredDebts(){
 const start=$("reportStart")?.value||"",end=$("reportEnd")?.value||"",status=$("reportStatus")?.value||"";
 return state.debts.filter(d=>{
  const date=String(d.tanggal||"").slice(0,10);
  return (!start||date>=start)&&(!end||date<=end)&&(!status||debtStatus(d)===status);
 }).slice().sort((a,b)=>String(b.tanggal||"").localeCompare(String(a.tanggal||"")));
}
function renderReport(){
 const rows=reportFilteredDebts();
 const total=rows.reduce((s,d)=>s+Number(d.jumlah_awal||0),0);
 const paid=rows.reduce((s,d)=>s+paymentTotal(d.id_hutang),0);
 const outstanding=rows.reduce((s,d)=>s+debtBalance(d),0);
 $("reportDebtCount").textContent=rows.length;
 $("reportPaidCount").textContent=rows.filter(d=>debtStatus(d)==="LUNAS").length;
 $("reportOpenCount").textContent=rows.filter(d=>debtStatus(d)!=="LUNAS").length;
 $("reportTotalAmount").textContent=rupiah(total);
 $("reportPaidAmount").textContent=rupiah(paid);
 $("reportOutstandingAmount").textContent=rupiah(outstanding);
 $("reportRows").innerHTML=rows.map(d=>{
  const c=state.customers.find(x=>String(x.id_pelanggan)===String(d.id_pelanggan));
  return '<tr><td>'+esc(walletDate(d.tanggal))+'</td><td>'+esc(c?.nama||"-")+'</td><td>'+esc(d.keterangan||"-")+'</td><td>'+rupiah(d.jumlah_awal)+'</td><td>'+rupiah(paymentTotal(d.id_hutang))+'</td><td>'+rupiah(debtBalance(d))+'</td><td>'+pill(debtStatus(d))+'</td></tr>';
 }).join("")||'<tr><td colspan="7" class="empty">Tidak ada transaksi pada filter ini.</td></tr>';
}
function printReport(){
 const rows=reportFilteredDebts();
 const start=$("reportStart").value||"Semua",end=$("reportEnd").value||"Semua";
 const body=rows.map(d=>{
  const c=state.customers.find(x=>String(x.id_pelanggan)===String(d.id_pelanggan));
  return '<tr><td>'+esc(walletDate(d.tanggal))+'</td><td>'+esc(c?.nama||"-")+'</td><td>'+esc(d.keterangan||"-")+'</td><td>'+rupiah(d.jumlah_awal)+'</td><td>'+rupiah(paymentTotal(d.id_hutang))+'</td><td>'+rupiah(debtBalance(d))+'</td><td>'+esc(debtStatus(d))+'</td></tr>';
 }).join("");
 const w=window.open("about:blank","_blank","width=1000,height=750");if(!w){alert("Izinkan pop-up browser untuk mencetak laporan.");return;}
 w.document.write('<!doctype html><html lang="id"><head><meta charset="utf-8"><title>Laporan Piutang KK PRINTING</title><style>body{font:12px Arial;color:#172338;padding:20px}h2,p{text-align:center;margin:5px}table{border-collapse:collapse;width:100%;margin-top:20px}th,td{border:1px solid #ccd3dd;padding:8px;text-align:left}th{background:#eef2f7}@page{size:landscape;margin:12mm}</style></head><body><h2>KK PRINTING & STATIONERY</h2><p>LAPORAN PIUTANG</p><p>Periode: '+esc(start)+' s/d '+esc(end)+'</p><table><thead><tr><th>Tanggal</th><th>Pelanggan</th><th>Keterangan</th><th>Hutang</th><th>Terbayar</th><th>Sisa</th><th>Status</th></tr></thead><tbody>'+body+'</tbody></table><script>window.onload=()=>window.print();<\/script></body></html>');
 w.document.close();
}

$("reportStart").value=new Date(new Date().getFullYear(),new Date().getMonth(),1).toISOString().slice(0,10);
$("reportEnd").value=today();
$("reportStart").addEventListener("change",renderReport);$("reportEnd").addEventListener("change",renderReport);$("reportStatus").addEventListener("change",renderReport);
$("printReport").onclick=printReport;
$("customerSearch").addEventListener("input",render);$("debtSearch").addEventListener("input",render);$("statusFilter").addEventListener("change",render);
$("saveSettings").onclick=()=>{state.apiUrl=$("apiUrl").value.trim();localStorage.setItem("kksh_api_url",state.apiUrl);$("settingsMessage").textContent="URL disimpan di browser ini.";refresh();};
$("testConnection").onclick=async()=>{try{const r=await api("getAll");$("settingsMessage").textContent="Koneksi berhasil. Data berhasil dibaca.";state.customers=r.customers||[];state.debts=r.debts||[];state.payments=r.payments||[];render();$("connectionText").textContent="Terhubung ke Google Sheets";$("connectionDot").parentElement.classList.add("connected");}catch(e){$("settingsMessage").textContent="Tes gagal: "+e.message;}};
$("exportCsv").onclick=()=>{const rows=[["Tanggal","Pelanggan","Keterangan","Jumlah Hutang","Terbayar","Sisa","Status"],...state.debts.map(d=>[d.tanggal,state.customers.find(c=>c.id_pelanggan===d.id_pelanggan)?.nama||"",d.keterangan,d.jumlah_awal,paymentTotal(d.id_hutang),debtBalance(d),debtStatus(d)])];const csv=rows.map(r=>r.map(v=>'"'+String(v??"").replaceAll('"','""')+'"').join(",")).join("\r\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}));a.download="laporan-kk-smart-hutang.csv";a.click();URL.revokeObjectURL(a.href);};
$("apiUrl").value=state.apiUrl;render();refresh();
$("walletAccounts").addEventListener("click",e=>{const b=e.target.closest("[data-wallet-detail]");if(b)showWalletDetail(b.dataset.walletDetail);});

$("walletTransactions").addEventListener("click",e=>{const a=e.target.closest("[data-edit-wallet]"),d=e.target.closest("[data-delete-wallet]");if(a)editWalletTransaction(a.dataset.editWallet);if(d)deleteWalletTransaction(d.dataset.deleteWallet);});
$("walletDetailRows").addEventListener("click",e=>{const a=e.target.closest("[data-edit-wallet]"),d=e.target.closest("[data-delete-wallet]");if(a){$("walletDetailDialog").close();editWalletTransaction(a.dataset.editWallet);}if(d){$("walletDetailDialog").close();deleteWalletTransaction(d.dataset.deleteWallet);}});
$("closeWalletDetail").onclick=()=>$("walletDetailDialog").close();
$("closeWalletDetailBottom").onclick=()=>$("walletDetailDialog").close();

$("closeDebtDetail").onclick=()=>$("debtDetailDialog").close();
$("closeDebtDetailBottom").onclick=()=>$("debtDetailDialog").close();

async function showArchives(){
 $("archiveContent").innerHTML='<p class="hint">Memuat arsip...</p>'; $("archiveDialog").showModal();
 try{
  const data=await api("getArchives");
  const sections=[["Hutang",data.debts||[]],["Pembayaran",data.payments||[]],["Titip Uang",data.walletTransactions||[]]];
  $("archiveContent").innerHTML=sections.map(([title,rows])=>'<h4>'+title+' ('+rows.length+')</h4><p class="hint">Data tersimpan di Google Sheets dan tidak dimuat saat aplikasi dibuka.</p>').join("");
 }catch(e){$("archiveContent").textContent="Gagal memuat arsip: "+e.message;}
}
$("viewArchives").onclick=showArchives;
$("closeArchive").onclick=()=>$("archiveDialog").close();
$("closeArchiveBottom").onclick=()=>$("archiveDialog").close();
$("resetPeriod").onclick=async()=>{
 if(!confirm("Buat backup Google Sheets, arsipkan seluruh riwayat transaksi, lalu bawa sisa hutang dan saldo titipan ke periode baru?"))return;
 if(!confirm("Konfirmasi terakhir: proses ini mengubah data aktif. Pastikan backup Google Drive dapat dibuat."))return;
 $("resetPeriod").disabled=true;$("archiveMessage").textContent="Memproses backup dan reset...";
 try{
  const r=await api("resetPeriod",{resetKey});
  $("archiveMessage").innerHTML='Reset berhasil. Backup: <a target="_blank" rel="noopener" href="'+esc(r.backupUrl)+'">'+esc(r.backupName)+'</a>. Arsip hutang: '+r.archived.debts+', pembayaran: '+r.archived.payments+', titipan: '+r.archived.walletTransactions+'. Saldo hutang dibawa: '+r.carried.openDebts+' transaksi. Saldo titipan dibawa: '+r.carried.walletAccounts+' pelanggan.';
  await refresh();
 }catch(e){$("archiveMessage").textContent="Reset gagal: "+e.message+" Data aktif tidak boleh dianggap sudah direset; periksa backup dan sheet arsip.";
 }finally{$("resetPeriod").disabled=false;}
};
