const previewKey = "dharashiv-ticket-preview-v1";
const sample = ["DC-102","29 Nov 2026","Sample User","","Citizen / Customer","Medium","App Crash / Slow / UI Bug","Login","Android","The app closes when the login screen opens.","","","","Open",""];
function previewRows() {
  const saved = localStorage.getItem(previewKey);
  return saved ? JSON.parse(saved) : [[...sample]];
}
function previewSave(rows) { localStorage.setItem(previewKey, JSON.stringify(rows)); }
async function previewRequest(_, options) {
  const payload = JSON.parse(options.body);
  const rows = previewRows();
  if (payload.action === "track") {
    const ticket = rows.find(row => row[0] === payload.id);
    return {ok: true, json: async () => ticket ? {status:"ok",ticketStatus:ticket[13]} : {status:"not_found"}};
  }
  const id = "DC-" + payload.requestId.replace(/-/g, "").toUpperCase();
  if (!rows.some(row => row[0] === id)) {
    const ticket = [...sample];
    ticket[0] = id;
    ticket[1] = new Date().toLocaleDateString();
    ticket[9] = "Sample ticket created in this preview.";
    previewSave([ticket, ...rows]);
  }
  return {ok: true, text: async () => JSON.stringify({status:"ok",id})};
}
const google = {script:{get run() {
  let success = () => {};
  let failure = () => {};
  function run(action) { Promise.resolve().then(action).then(success, failure); }
  return {
    withSuccessHandler(handler) { success = handler; return this; },
    withFailureHandler(handler) { failure = handler; return this; },
    listTickets(offset, query, status) {
      run(() => {
        const rows = previewRows().filter(row => row[0].includes(query.trim().toUpperCase()) && (!status || row[13] === status));
        return {rows:rows.slice(offset, offset+25),offset,total:rows.length,sheetUrl:""};
      });
    },
    updateTicket(id, status, resolution) {
      run(() => {
        if (status === "Resolved" && !resolution.trim()) throw new Error("Enter a resolution before closing the ticket.");
        const rows = previewRows();
        const row = rows.find(ticket => ticket[0] === id);
        if (!row) throw new Error("Ticket not found");
        row[13] = status;
        row[14] = resolution;
        previewSave(rows);
      });
    },
    getTicketScreenshot() { run(() => ""); }
  };
}}};
