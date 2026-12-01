// إعدادات الربط السحابي مع قاعدة بيانات PostgreSQL عبر Supabase
window.BRISK_SUPABASE_URL = "https://ekdrfjroglrmbtosdfrz.supabase.co";
window.BRISK_SUPABASE_KEY = "sb_publishable_UyCTVLRlpIN1prWb2EEAsg_H4-MlYam";

window.sb = window.supabase.createClient(
  window.BRISK_SUPABASE_URL,
  window.BRISK_SUPABASE_KEY
);

// دالة مساعدة لعرض التنبيهات
window.showAlert = function (elId, msg, type = "error") {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = msg;
  el.className = "alert-box " + (type === "success" ? "alert-success" : "alert-error");
  el.style.display = "block";
};

window.togglePass = function (inputId, btn) {
  const inp = document.getElementById(inputId);
  if (!inp) return;
  if (inp.type === "password") {
    inp.type = "text";
    btn.textContent = "🙈";
  } else {
    inp.type = "password";
    btn.textContent = "👁️";
  }
};

window.checkPasswordStrength = function (val, barId, textId) {
  const bar = document.getElementById(barId);
  const txt = document.getElementById(textId);
  if (!bar || !txt) return;
  let score = 0;
  if (val.length >= 6) score++;
  if (/[a-zA-Z؀-ۿ]/.test(val) && /[0-9]/.test(val)) score++;
  if (val.length >= 10 || /[^a-zA-Z0-9؀-ۿ]/.test(val)) score++;

  if (!val) {
    bar.style.width = "0%";
    txt.textContent = "";
  } else if (score <= 1) {
    bar.style.width = "33%";
    bar.style.background = "#dc2626";
    txt.textContent = "قوة كلمة المرور: ضعيفة";
    txt.style.color = "#dc2626";
  } else if (score === 2) {
    bar.style.width = "66%";
    bar.style.background = "#e6b036";
    txt.textContent = "قوة كلمة المرور: متوسطة";
    txt.style.color = "#b45309";
  } else {
    bar.style.width = "100%";
    bar.style.background = "#16a34a";
    txt.textContent = "قوة كلمة المرور: قوية";
    txt.style.color = "#16a34a";
  }
};
