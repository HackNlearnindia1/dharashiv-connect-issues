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
    return {ok: true, json: async () => {
      if (!ticket) return {status:"not_found"};
      const result = {status:"ok",ticketStatus:ticket[13]};
      if (/^DC-[A-F0-9]{32}$/.test(ticket[0])) {
        result.ticket = {id:ticket[0],date:ticket[1],role:ticket[4],severity:ticket[5],categories:ticket[6],
          screen:ticket[7],device:ticket[8],description:ticket[9],remarks:ticket[10],attachmentName:ticket[11],resolution:ticket[14]};
      }
      return result;
    }};
  }
  const id = "DC-" + payload.requestId.replace(/-/g, "").toUpperCase();
  if (!rows.some(row => row[0] === id)) {
    const ticket = [...sample];
    ticket[0] = id;
    ticket[1] = new Date().toLocaleDateString();
    ticket[4] = payload.role;
    ticket[5] = payload.severity;
    ticket[6] = payload.categories.join(" | ");
    ticket[7] = payload.screen;
    ticket[8] = payload.device;
    ticket[9] = payload.description;
    ticket[10] = payload.remarks;
    ticket[11] = payload.attachment?.name || "";
    ticket[12] = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(payload.attachment?.dataUrl || "") ? payload.attachment.dataUrl : "";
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
    getTicketScreenshot(id) { run(() => previewRows().find(row => row[0] === id)?.[12] || ""); }
  };
}}};
