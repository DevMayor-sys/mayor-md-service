// MAYOR MD public site
const $ = (id) => document.getElementById(id);
let currentPhone = null;
let pollInterval = null;
let countdownInterval = null;

// Tab switching
document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    tab.classList.add("active");
    $(tab.dataset.tab + "-panel").classList.add("active");
  });
});

function showStage(id) {
  ["connect-stage", "code-stage", "qr-stage", "success-stage", "error-stage"].forEach((s) => {
    $(s).classList.add("hidden");
  });
  $(id).classList.remove("hidden");
}

function showError(msg) {
  if (pollInterval) clearInterval(pollInterval);
  if (countdownInterval) clearInterval(countdownInterval);
  $("error-msg").textContent = msg;
  showStage("error-stage");
}

function cleanPhone(s) { return (s || "").replace(/[^0-9]/g, ""); }

async function startPairing() {
  const phone = cleanPhone($("phone-pair").value);
  if (!phone || phone.length < 8) {
    alert("Please enter a valid phone number with country code (no +).");
    return;
  }
  $("get-code-btn").disabled = true;
  $("get-code-btn").textContent = "Connecting...";
  try {
    const res = await fetch("/api/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    currentPhone = data.phone;
    if (data.status === "already_connected") {
      $("connected-phone").textContent = "+" + currentPhone;
      showStage("success-stage");
      return;
    }
    showStage("code-stage");
    pollStatus("code");
  } catch (e) {
    showError(e.message);
  } finally {
    $("get-code-btn").disabled = false;
    $("get-code-btn").textContent = "Connect via Pairing Code";
  }
}

async function startQR() {
  const phone = cleanPhone($("phone-qr").value);
  if (!phone || phone.length < 8) {
    alert("Please enter a valid phone number with country code (no +).");
    return;
  }
  $("get-qr-btn").disabled = true;
  $("get-qr-btn").textContent = "Generating...";
  try {
    const res = await fetch("/api/qr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    currentPhone = data.phone;
    if (data.status === "already_connected") {
      $("connected-phone").textContent = "+" + currentPhone;
      showStage("success-stage");
      return;
    }
    showStage("qr-stage");
    pollStatus("qr");
  } catch (e) {
    showError(e.message);
  } finally {
    $("get-qr-btn").disabled = false;
    $("get-qr-btn").textContent = "Connect via QR Code";
  }
}

function pollStatus(mode) {
  let attempts = 0;
  let codeShown = false;
  pollInterval = setInterval(async () => {
    attempts++;
    if (attempts > 90) {
      clearInterval(pollInterval);
      showError("Connection timed out. Please try again.");
      return;
    }
    try {
      const r = await fetch("/api/status/" + currentPhone);
      const d = await r.json();
      if (d.error) {
        clearInterval(pollInterval);
        return showError(d.error);
      }
      if (mode === "code" && d.pairingCode && !codeShown) {
        $("code-value").textContent = d.pairingCode;
        codeShown = true;
        startCountdown(60);
      }
      if (mode === "qr" && d.qr) {
        $("qr-img").src = d.qr;
      }
      if (d.status === "connected") {
        clearInterval(pollInterval);
        if (countdownInterval) clearInterval(countdownInterval);
        $("connected-phone").textContent = "+" + currentPhone;
        showStage("success-stage");
      }
      if (d.status === "logged_out") {
        clearInterval(pollInterval);
        showError("Connection was rejected. Try again.");
      }
    } catch (e) {
      // ignore transient errors
    }
  }, 2000);
}

function startCountdown(secs) {
  if (countdownInterval) clearInterval(countdownInterval);
  let s = secs;
  $("countdown").textContent = s;
  countdownInterval = setInterval(() => {
    s--;
    $("countdown").textContent = Math.max(0, s);
    if (s <= 0) clearInterval(countdownInterval);
  }, 1000);
}

async function disconnect() {
  if (!currentPhone) return;
  if (!confirm("Disconnect Mayor-MD from your WhatsApp?")) return;
  try {
    await fetch("/api/disconnect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: currentPhone }),
    });
  } catch (_) {}
  resetAll();
}

function resetAll() {
  if (pollInterval) clearInterval(pollInterval);
  if (countdownInterval) clearInterval(countdownInterval);
  currentPhone = null;
  $("phone-pair").value = "";
  $("phone-qr").value = "";
  showStage("connect-stage");
}

// Event listeners
$("get-code-btn").addEventListener("click", startPairing);
$("get-qr-btn").addEventListener("click", startQR);
$("disconnect-btn").addEventListener("click", disconnect);
$("code-cancel").addEventListener("click", resetAll);
$("qr-cancel").addEventListener("click", resetAll);
$("error-back").addEventListener("click", resetAll);
