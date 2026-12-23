// The page that asks for the address of the tool. A plain script: it runs before any server is
// chosen, and is bundled by nothing. The sentences are here and not in the console's locales
// because the console is not loaded yet; English and French, as the console.
const texts = {
  en: {
    title: "Connect to your tool",
    help: "Give the address of the tool you installed, for example http://localhost:8080 or https://tool.example.com.",
    failed: (address) => `${address} does not answer. Check that the tool runs, then try again.`,
    invalid: "This is not an address of a website. Start with http:// or https://.",
    label: "Address of the tool",
    submit: "Connect",
  },
  fr: {
    title: "Connexion à votre outil",
    help: "Indiquez l'adresse de l'outil que vous avez installé, par exemple http://localhost:8080 ou https://outil.exemple.fr.",
    failed: (address) => `${address} ne répond pas. Vérifiez que l'outil tourne, puis réessayez.`,
    invalid: "Ce n'est pas une adresse de site. Commencez par http:// ou https://.",
    label: "Adresse de l'outil",
    submit: "Se connecter",
  },
};

const t = navigator.language.toLowerCase().startsWith("fr") ? texts.fr : texts.en;
document.documentElement.lang = t === texts.fr ? "fr" : "en";
const $ = (id) => document.getElementById(id);
const error = $("error");
const input = $("address");

$("title").textContent = t.title;
$("help").textContent = t.help;
$("label").textContent = t.label;
$("submit").textContent = t.submit;

const failed = new URLSearchParams(location.search).get("failed");
if (failed) {
  error.textContent = t.failed(failed);
  error.hidden = false;
  input.value = failed;
}
input.focus();

$("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const { ok } = await window.desktop.connect(input.value);
  if (!ok) {
    error.textContent = t.invalid;
    error.hidden = false;
  }
});
