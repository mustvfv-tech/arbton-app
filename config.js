// ====== إعدادات ARBTON — عدّل هنا فقط ======
window.CONFIG = {
  BRAND: "ARBTON",
  VERSION: "20", // لو غيّرت أي ملف، زوّد الرقم هنا وفي index.html (?v=)
  // اسم البوت اللي هتعمله من BotFather (من غير @)
  BOT_USERNAME: "ARBTONGIFTS_BOT",
  // رابط الـ Backend — يفعّل التنبيهات وإرسال الصور للشات. سيبه فاضي لو لسه.
  API_URL: "https://arbton.arbwhales.com",
  // مصدر بيانات الأسعار (فرع data في الريبو) — لازم يتكتب صراحة لأن الاستنتاج التلقائي بيشتغل على github.io بس
  DATA_BASE: "https://raw.githubusercontent.com/mustvfv-tech/arbton-app/data/",
  // نسخة الداتا عبر Vercel (كاش على الـ edge) — بتشتغل بس على نطاق Vercel، ولو وقعت بنرجع لـ DATA_BASE تلقائي
  DATA_PROXY: "/d/",
  DATA_PROXY_HOSTS: ["arbwhales.com", "www.arbwhales.com"],
  // فيديو افتتاحي عند فتح التطبيق (ارفع الملف intro.mp4 في الريبو). اتركه "" لإلغائه
  INTRO: "intro.mp4"
};
