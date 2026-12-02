// Existing auth callbacks can still land on the historical root redirect URL.
if (/^#.*(?:access_token|error_description|refresh_token)=/.test(location.hash) ||
    new URLSearchParams(location.search).has("code")) {
  location.replace("/login" + location.search + location.hash);
}
const demoForm = document.querySelector("form");
demoForm?.addEventListener("submit", () => {
  const button = demoForm.querySelector("button");
  button.disabled = true;
  button.textContent = "جارِ فتح التجربة…";
});
addEventListener("pageshow", () => {
  const button = demoForm?.querySelector("button");
  if (!button) return;
  button.disabled = false;
  button.textContent = "جرّب النظام";
});
