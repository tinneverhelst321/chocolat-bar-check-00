"use strict";

// Expected files: ./model/model.json, ./model/metadata.json, and weights.bin.
const MODEL_BASE = "./model/";
const MIN_MODEL_CONFIDENCE = 0.90;

const $ = (id) => document.getElementById(id);
let chocolateModel = null;
let stream = null;
let labelStream = null;
let labelPreviewUrl = null;
let labelScanning = false;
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

// These rules are for a classroom demonstration, not an allergy-safety certification.
// A *complete, legible* ingredients section is required for any positive OCR result.
const DAIRY_EXTRA = [
  "melkchocolade", "chocolademelk", "melkchocoladepoeder", "karnemelk", "karnemelkpoeder",
  "gecondenseerde melk", "geevaporeerde melk", "koffiemelk", "melkextract",
  "droge melkbestanddelen", "gehydrolyseerd melkeiwit", "wei isolaat",
  "wei concentraat", "weipermeaat", "gedemineraliseerd weipoeder",
  "zoete wei", "zure wei", "kaliumcaseinaat", "lactoferrine",
  "melkboter", "boterconcentraat", "geklaarde boter", "roompoeder", "koffieroom",
  "smeerkaas", "kaaspoeder", "vla", "wrongel", "pudding",
  "melkaroma", "boteraroma", "roomaroma", "kaasaroma",
  "milk chocolate", "milk solids", "condensed milk", "evaporated milk",
  "dried milk", "buttermilk", "milkfat", "milkfat powder", "dairy cream",
  "whey isolate", "whey concentrate", "whey protein concentrate",
  "lactoglobulin", "lactalbumin", "milk derivative", "cheese powder",
  "chocolat au lait", "chocolat lait", "poudre de lait", "lait entier",
  "lait ecreme en poudre", "proteine de lait", "proteines de lait",
  "lactoserum en poudre", "babeurre", "beurre de lait", "matiere grasse du lait",
  "creme de lait", "fromage", "poudre de fromage", "yaourt"
];
const DAIRY_ALL = [...new Set([...DAIRY, ...DAIRY_EXTRA])];

// Avoid matching cow's milk inside obvious plant-derived ingredient names.
// Also distinguish precautionary sentences from actual ingredients.
const NON_DAIRY_EXCEPTIONS = [
  ...FALSE_POSITIVE_PHRASES,
  "cocoa mass", "cacaomassa", "cocoa powder", "cacaopoeder",
  "coconut cream", "creme de coco", "cocosroom", "kokosroom",
  "oat cream", "soy cream", "soja room", "cashew cream",
  "almond butter", "peanut butter", "pindakaas", "notenboter",
  "shea butter", "kariteboter", "beurre de karite",
  "lactose free", "lactosevrij", "sans lactose"
];
const PRECAUTION_EXTRA = [
  "kan sporen bevatten van", "kan bevatten", "kan bevatten melk",
  "may also contain milk", "may contain", "may contain traces of",
  "peut contenir", "peut contenir des traces de", "traces possibles de lait",
  "mogelijk sporen van melk", "gemaakt in een fabriek waar melk wordt verwerkt"
];
const INGREDIENT_HEADERS = ["ingredienten", "ingredients", "ingredient", "ingredientenlijst", "ingredient list", "ingredientes", "composition"];

function eraseExactPhrase(text, phrase) {
  const norm = normalize(phrase);
  if (!norm) return text;
  return (" " + text + " ").replaceAll(" " + norm + " ", " ").trim();
}
function classifyIngredients(raw, ocrConfidence) {
  const text = normalize(raw);
  const words = text.split(" ").filter(Boolean);
  // Explicit restricted terms should still trigger on short, cropped ingredient lists.
  // If a legibility estimate is especially low, only an explicit warning is shown.
  const lowConfidence = Number.isFinite(ocrConfidence) && ocrConfidence < 50;
  let scan = text;
  for (const phrase of NON_DAIRY_EXCEPTIONS) scan = eraseExactPhrase(scan, phrase);
  for (const phrase of PRECAUTION_PHRASES) scan = eraseExactPhrase(scan, phrase);
  for (const phrase of NEGATION_PHRASES) scan = eraseExactPhrase(scan, phrase);
  // After exact removals, remove likely standalone trace-warning clauses.
  // Only from their trigger to line/sentence end, not the ingredient list before them.
  scan = scan.replace(/(?:kan sporen van|kan sporen bevatten van|may contain traces of|may contain|peut contenir des traces de|peut contenir)\s+(?:[a-z]+\s+){0,12}(?:melk|milk|lait)(?:\s|$)/g, " ");
  const hits = [...new Set(DAIRY_ALL.filter(term => hasPhrase(scan, term)))];
  if (hits.length) return {state:"no", reason:`Found in the recognised text: ${hits.slice(0, 5).join(", ")}. Verify against the original label.`};
  if (words.length < 8 || text.length < 45) return {state:"unknown", reason:"Not enough readable text. Photograph the complete ingredients list, including any allergen warning."};
  if (lowConfidence) return {state:"unknown", reason:"The label was difficult to read (low OCR confidence). Make a sharper photo."};
  const hasHeader = INGREDIENT_HEADERS.some(h => hasPhrase(text, h));
  if (!hasHeader) return {state:"unknown", reason:"The ingredients heading was not recognised. Include the complete ingredients list and scan again."};
  return {state:"yes", reason:"No terms from your configured milk-ingredient list were detected in the OCR text. This is NOT a guarantee of allergy safety: check the complete original label."};
}

// Enlarge small package lettering before OCR. Keep within reasonable memory limits on mobile.
async function improveLabelImage(file) {
  const img = await loadPhoto(file);
  const canvas = document.createElement("canvas");
  const targetWidth = Math.min(2200, Math.max(img.naturalWidth || img.width, 1500));
  const scale = targetWidth / (img.naturalWidth || img.width);
  canvas.width = Math.round((img.naturalWidth || img.width) * scale);
  canvas.height = Math.round((img.naturalHeight || img.height) * scale);
  const ctx = canvas.getContext("2d", {willReadFrequently:true});
  if (!ctx) throw new Error("Could not prepare image for OCR.");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const pixels = frame.data;
  // Enhance contrast mildly without turning coloured labels into unreadable black/white.
  for (let i=0;i<pixels.length;i+=4) {
    const grey = 0.299*pixels[i] + 0.587*pixels[i+1] + 0.114*pixels[i+2];
    const adjusted = Math.max(0, Math.min(255, (grey-128)*1.24+128));
    pixels[i] = pixels[i+1] = pixels[i+2] = adjusted;
  }
  ctx.putImageData(frame, 0, 0);
  return canvas;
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
function updateLabelProgress(message, fraction) {
  $("ocr-progress").hidden = false;
  $("ocr-progress-text").textContent = message;
  if (Number.isFinite(fraction)) $("ocr-progress-fill").style.width = `${Math.max(0,Math.min(100,Math.round(fraction*100)))}%`;
  $("label-status").textContent = message;
}
function showLabelPhoto(file) {
  if (labelPreviewUrl) URL.revokeObjectURL(labelPreviewUrl);
  labelPreviewUrl = URL.createObjectURL(file);
  $("label-preview").src = labelPreviewUrl;
  $("label-photo-name").textContent = `Photo ready: ${file.name || "camera-photo.jpg"}`;
  $("label-preview-wrap").hidden = false;
  $("ocr-progress").hidden = true;
  $("ocr-progress-fill").style.width = "0%";
  $("ocr-details").hidden = true;
  resetResult();
}
function setLabelBusy(busy) {
  labelScanning = busy;
  $("label-upload").disabled = busy;
  $("label-camera-capture").disabled = busy;
  $("label-camera-start").disabled = busy;
}
async function startLabelCamera() {
  resetResult();
  if (!navigator.mediaDevices?.getUserMedia) {
    $("label-status").textContent = "Camera unavailable. Use photo upload or open this website over HTTPS.";
    return;
  }
  try {
    await stopLabelCamera();
    labelStream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}},audio:false});
    const v = $("label-video");
    v.srcObject = labelStream;
    await v.play();
    $("label-camera-frame").hidden = false;
    $("label-camera-start").hidden = true;
    $("label-camera-capture").hidden = false;
    $("label-camera-stop").hidden = false;
    $("label-status").textContent = "Camera ready. Fill the frame with the ingredients and tap TAKE PHOTO.";
  } catch (error) {
    console.error("Label camera error",error);
    $("label-status").textContent = "Camera could not start. Allow camera access or upload a photo.";
  }
}
async function stopLabelCamera() {
  if (labelStream) {labelStream.getTracks().forEach(t=>t.stop()); labelStream=null;}
  $("label-video").srcObject = null;
  $("label-camera-frame").hidden = true;
  $("label-camera-start").hidden = false;
  $("label-camera-capture").hidden = true;
  $("label-camera-stop").hidden = true;
}
async function captureLabelPhoto() {
  const v=$("label-video");
  if (!labelStream || v.readyState<2 || labelScanning) return;
  const c=document.createElement("canvas");
  c.width=v.videoWidth; c.height=v.videoHeight;
  if (!c.width || !c.height) {$("label-status").textContent="Camera is not ready yet.";return;}
  c.getContext("2d").drawImage(v,0,0);
  const blob=await new Promise(resolve=>c.toBlob(resolve,"image/jpeg",0.93));
  if (!blob) {$("label-status").textContent="Could not capture photo.";return;}
  const file=new File([blob],`ingredients-${Date.now()}.jpg`,{type:"image/jpeg"});
  await stopLabelCamera();
  showLabelPhoto(file);
  await scanLabel(file);
}
async function scanLabel(file) {
  if (!file || labelScanning) return;
  setLabelBusy(true);
  resetResult();
  $("ocr-details").hidden = true;
  $("ocr-output").textContent = "";
  updateLabelProgress("Photo received. Preparing ingredients image…",0.08);
  try {
    if (!window.Tesseract) throw new Error("OCR library did not load. Check your internet connection.");
    const enhanced = await improveLabelImage(file);
    updateLabelProgress("Starting text recognition (the first scan may download language files)…",0.2);
    if (!ocrWorker) {
      ocrWorker = await Tesseract.createWorker(["nld", "fra", "eng"],1,{
        logger: (event) => {
          if (event.status === "recognizing text") {
            updateLabelProgress(`Reading text… ${Math.round((event.progress||0)*100)}%`,0.35+(event.progress||0)*0.55);
          } else if (event.status && event.progress != null) {
            updateLabelProgress(`OCR: ${event.status}…`,Math.min(.33,.22+event.progress*.11));
          }
        }
      });
    }
    updateLabelProgress("Reading ingredients…",0.38);
    const {data} = await ocrWorker.recognize(enhanced);
    const recognised = (data.text || "").trim();
    $("ocr-output").textContent = recognised || "No readable text detected.";
    $("ocr-details").hidden = false;
    $("ocr-details").open = true;
    updateLabelProgress("Checking recognised ingredients…",0.96);
    const outcome = classifyIngredients(recognised, data.confidence);
    if (outcome.state === "no") showResult("NOT TINNE PROOF",outcome.reason,true);
    else if (outcome.state === "yes") showResult("TINNE PROOF",outcome.reason);
    else showResult("SCAN AGAIN",outcome.reason);
    updateLabelProgress("Scan complete — see the result and recognised text below.",1);
    const score = Number.isFinite(data.confidence) ? ` OCR confidence: ${Math.round(data.confidence)}%.` : "";
    $("label-status").textContent = `Text recognition completed.${score} Compare the text with the original label.`;
  } catch (error) {
    console.error("OCR scan error",error);
    showResult("SCAN AGAIN","OCR failed. Please try a clearer photo of the full ingredients label.");
    $("label-status").textContent = `OCR error: ${error.message}`;
    $("ocr-progress").hidden=true;
  } finally {setLabelBusy(false);}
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
  else stopLabelCamera();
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
$("label-upload").addEventListener("change",async(event)=>{
  const file=event.target.files?.[0];
  if (!file) return;
  showLabelPhoto(file);
  await scanLabel(file);
  event.target.value=""; // Allow choosing the same image again for a repeat test.
});
$("label-camera-start").addEventListener("click",startLabelCamera);
$("label-camera-capture").addEventListener("click",captureLabelPhoto);
$("label-camera-stop").addEventListener("click",stopLabelCamera);
window.addEventListener("pagehide",()=>{ if(stream) stream.getTracks().forEach((t)=>t.stop()); if(labelStream) labelStream.getTracks().forEach((t)=>t.stop()); if(labelPreviewUrl) URL.revokeObjectURL(labelPreviewUrl); if(ocrWorker) ocrWorker.terminate(); });
loadChocolateModel();
