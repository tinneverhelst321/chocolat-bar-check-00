"use strict";

// Expected files: ./model/model.json, ./model/metadata.json, and weights.bin.
const MODEL_BASE = "./model/";
const MIN_MODEL_CONFIDENCE = 0.90;

const $ = (id) => document.getElementById(id);
let chocolateModel = null;
let stream = null;
let ocrWorker = null;
let currentMode = "bar";

const normalize = (value) => String(value || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[-_/]/g, " ")
  .replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();

// Match a complete word/phrase; don't mistake cocoa butter for dairy butter.
function hasPhrase(normalizedText, phrase) {
  const p = normalize(phrase);
  return p && (" " + normalizedText + " ").includes(" " + p + " ");
}

// IMPORTANT: This is a deliberately bounded prototype dictionary, not
// an exhaustive/medically validated allergen rulebook.
const DAIRY = [
  "melk", "koemelk", "volle melk", "magere melk", "halfvolle melk",
  "melkpoeder", "volle melkpoeder", "magere melkpoeder", "melk bestanddelen",
  "melkbestanddelen", "melkeiwit", "melkeiwitten", "melkvet", "melksuiker",
  "wei", "weipoeder", "wei eiwit", "weieiwit", "wei isolaat", "wei concentraat",
  "whey", "whey powder", "whey protein", "milk", "milk powder", "skimmed milk powder",
  "whole milk powder", "milk solids", "milk protein", "milk fat",
  "caseine", "casein", "caseinate", "caseinaat", "sodium caseinate",
  "calcium caseinate", "natriumcaseinaat", "calciumcaseinaat",
  "lactose", "lactalbumine", "lactoglobuline", "lactose monohydrate",
  "boter", "roomboter", "botervet", "boterolie", "boterpoeder", "ghee",
  "butter", "butter oil", "butterfat", "clarified butter",
  "room", "slagroom", "zure room", "creme fraiche", "cream", "sour cream",
  "kaas", "kaaspoeder", "kwark", "plattekaas", "yoghurt", "yogurt", "yoghurtpoeder",
  "kefir", "whey permeate", "lait", "lait en poudre", "lait ecreme",
  "proteines de lait", "matiere grasse laitiere", "lactoserum", "poudre de lactoserum",
  "caseine", "caséine", "beurre", "beurre concentre", "creme", "fromage", "yaourt"
];

// 'May contain milk' is an opt-in personal preference for this prototype;
// it is NOT a general safety statement for cow's-milk allergy.
const PRECAUTION_PHRASES = [
  "kan melk bevatten", "kan sporen van melk bevatten", "kan sporen bevatten van melk",
  "may contain milk", "may contain traces of milk", "may contain traces of dairy",
  "peut contenir du lait", "peut contenir des traces de lait",
  "traces eventuelles de lait", "sporen van melk"
];
const NEGATION_PHRASES = [
  "zonder melk", "melkvrij", "vrij van melk", "bevat geen melk",
  "milk free", "dairy free", "contains no milk", "no milk ingredients",
  "sans lait", "sans produits laitiers"
];
const FALSE_POSITIVE_PHRASES = [
  "cacaoboter", "cocoa butter", "beurre de cacao", "kokosmelk", "coconut milk",
  "lait de coco", "amandelmelk", "almond milk", "havermelk", "oat milk",
  "melkzuur", "lactic acid", "acide lactique", "melkzuurbacterien"
];

function stripRecognizedContext(text) {
  let cleaned = normalize(text);
  // Remove known non-dairy words/phrases before searching generic milk/butter.
  for (const phrase of FALSE_POSITIVE_PHRASES) cleaned = cleaned.replaceAll(normalize(phrase), " ");
  for (const phrase of PRECAUTION_PHRASES) cleaned = cleaned.replaceAll(normalize(phrase), " ");
  for (const phrase of NEGATION_PHRASES) cleaned = cleaned.replaceAll(normalize(phrase), " ");
  return cleaned.replace(/\s+/g, " ").trim();
}
function classifyIngredients(raw) {
  const normalized = normalize(raw);
  if (!normalized || normalized.length < 25) return {state:"unknown", reason:"Not enough readable text. Photograph the complete ingredients list again."};
  const scanned = stripRecognizedContext(raw);
  const hits = [...new Set(DAIRY.filter((term) => hasPhrase(scanned, term)))];
  if (hits.length) return {state:"no", reason:`Detected: ${hits.slice(0, 5).join(", ")}. Check the original label.`};
  return {state:"unknown", reason:"No matching dairy ingredient was found in the OCR text. This does not verify the product as allergy-safe. Check the original complete label."};
}

function resetResult() { $("result").hidden = true; }
function showResult(title, detail, negative = false) {
  $("result-heading").textContent = title;
  $("result-detail").textContent = detail;
  $("result").classList.toggle("negative", negative);
  $("result").hidden = false;
  $("result").scrollIntoView({behavior:"smooth", block:"nearest"});
}

function mapClassName(label) {
  const n = normalize(label);
  if (n === "no bar detected" || n.includes("no bar detected")) return "absent";
  if (n.includes("not tinne proof") || n.includes("not proof") || n.includes("niet tinne proof") || n.includes("non tinne proof")) return "no";
  if (n.includes("tinne proof") || n === "proof" || n.includes("tinneproof")) return "yes";
  return null;
}
async function loadChocolateModel() {
  try {
    if (!window.tmImage) throw new Error("Image recognition library did not load.");
    chocolateModel = await tmImage.load(MODEL_BASE + "model.json", MODEL_BASE + "metadata.json");
    const labels = chocolateModel.getClassLabels();
    const unknownLabels = labels.filter((label) => !mapClassName(label));
    if (unknownLabels.length) throw new Error(`Unknown class labels: ${unknownLabels.join(", ")}. Update mapClassName() in script.js.`);
    $("bar-status").textContent = "Model ready. Start the camera or upload a wrapper photo.";
  } catch (error) {
    console.error("Model load error", error);
    $("bar-status").textContent = `Model not ready: ${error.message}`;
  }
}
async function predictBar(source) {
  if (!chocolateModel) { $("bar-status").textContent = "Model is not ready yet."; return; }
  resetResult();
  $("bar-status").textContent = "Recognising wrapper…";
  try {
    const predictions = await chocolateModel.predict(source, false);
    predictions.sort((a,b) => b.probability - a.probability);
    const best = predictions[0];
    const runnerUp = predictions[1];
    if (best.probability < MIN_MODEL_CONFIDENCE || (runnerUp && best.probability-runnerUp.probability < 0.2)) {
      showResult("SCAN AGAIN", "The model is uncertain. Try better lighting or scan the ingredients instead.");
    } else {
      const mapped = mapClassName(best.className);
      if (mapped === "absent") showResult("NO BAR DETECTED", "No chocolate bar recognised. Show the wrapper clearly and try again.");
      else if (mapped === "no") showResult("NOT TINNE PROOF", `Recognised class: ${best.className} (${Math.round(best.probability*100)}% model confidence). Not a verified ingredients check.`, true);
      else if (mapped === "yes") showResult("TINNE PROOF", `Recognised class: ${best.className} (${Math.round(best.probability*100)}% model confidence). Check the original label: appearance cannot confirm allergen safety.`);
      else showResult("SCAN AGAIN", "Unrecognised model class. Check metadata.json.");
    }
    $("bar-status").textContent = "Scan completed.";
  } catch (error) {
    console.error("Prediction error", error);
    $("bar-status").textContent = "Recognition failed. Try another image.";
  }
}

async function startCamera() {
  resetResult();
  if (!navigator.mediaDevices?.getUserMedia) {
    $("bar-status").textContent = "Camera unavailable. Use photo upload or open this website using HTTPS."; return;
  }
  try {
    await stopCamera();
    stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}}, audio:false});
    const video = $("bar-video");
    video.srcObject = stream;
    await video.play();
    $("camera-placeholder").hidden = true;
    $("camera-scan").disabled = false;
    $("camera-stop").hidden = false;
    $("camera-start").hidden = true;
    $("bar-status").textContent = "Hold the chocolate wrapper inside the frame, then tap SCAN BAR.";
  } catch(error) {
    console.error(error);
    $("bar-status").textContent = "Camera access failed. Allow camera permission or upload a photo.";
  }
}
async function stopCamera() {
  if (stream) { stream.getTracks().forEach((t)=>t.stop()); stream = null; }
  $("bar-video").srcObject = null;
  $("camera-placeholder").hidden = false;
  $("camera-scan").disabled = true;
  $("camera-stop").hidden = true;
  $("camera-start").hidden = false;
}

function loadPhoto(file) {
  return new Promise((resolve,reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not load photo.")); };
    img.src = url;
  });
}
async function scanBarUpload(file) {
  if (!file) return;
  try { const image = await loadPhoto(file); await predictBar(image); }
  catch(error) { $("bar-status").textContent = error.message; }
}
async function scanLabel(file) {
  if (!file) return;
  resetResult();
  $("ocr-details").hidden = true;
  $("label-status").textContent = "Reading label… first scan may download language data.";
  try {
    if (!window.Tesseract) throw new Error("OCR library did not load.");
    if (!ocrWorker) ocrWorker = await Tesseract.createWorker(["nld", "fra", "eng"]);
    const {data} = await ocrWorker.recognize(file);
    $("ocr-output").textContent = data.text;
    $("ocr-details").hidden = false;
    const outcome = classifyIngredients(data.text);
    if (outcome.state === "no") showResult("NOT TINNE PROOF", outcome.reason, true);
    else showResult("CHECK THE LABEL", outcome.reason);
    $("label-status").textContent = "OCR scan completed. Please inspect the recognized text.";
  } catch(error) {
    console.error(error);
    $("label-status").textContent = "Could not scan this photo. Try a sharper image with the entire label.";
  }
}
function chooseMode(mode) {
  currentMode = mode;
  resetResult();
  const bar = mode === "bar";
  $("bar-panel").hidden = !bar;
  $("label-panel").hidden = bar;
  $("mode-bar").classList.toggle("active",bar);
  $("mode-label").classList.toggle("active",!bar);
  $("mode-bar").setAttribute("aria-pressed", String(bar));
  $("mode-label").setAttribute("aria-pressed", String(!bar));
  if (!bar) stopCamera();
}
$("mode-bar").addEventListener("click",()=>chooseMode("bar"));
$("mode-label").addEventListener("click",()=>chooseMode("label"));
$("camera-start").addEventListener("click",startCamera);
$("camera-stop").addEventListener("click",stopCamera);
$("camera-scan").addEventListener("click",()=>{
  const video = $("bar-video");
  if (video.readyState >= 2) predictBar(video);
});
$("bar-upload").addEventListener("change",(event)=>scanBarUpload(event.target.files?.[0]));
$("label-upload").addEventListener("change",(event)=>scanLabel(event.target.files?.[0]));
window.addEventListener("pagehide",()=>{ if(stream) stream.getTracks().forEach((t)=>t.stop()); if(ocrWorker) ocrWorker.terminate(); });
loadChocolateModel();
