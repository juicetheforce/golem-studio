// Fits a body to the views away from the page, which stays usable meanwhile. Gets { who, views } and answers with { step } as it goes
// along, then { tries, notes } or { error }.
import { body } from "./data.js";
import { STEPS, firstTries } from "./fit.js";
import { strangers } from "./views.js";

const loading = body();
loading.catch(() => {});        // whoever asks for a fit hears about it
self.onmessage = async ({ data: { who, views } }) => {
  try {
    const m = await loading, { tries, odd } = firstTries(m, who, views, (n) => self.postMessage({ step: n / STEPS }));
    self.postMessage({ tries, notes: strangers(views, odd) });
  } catch (e) { self.postMessage({ error: e.message }); }
};
