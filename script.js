
"use strict";

// SETTINGS
const MODEL_BASE = "./model/";
const MIN_MODEL_CONFIDENCE = 0.90;

const $ = id => document.getElementById(id);

let chocolateModel = null;
let stream = null;
let labelStream = null;
let ocrWorker = null;
let labelScanning = false;
let labelPreviewUrl = null;

// TEXT PROCESSING
const normalize = value => String(value || "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[-_/]/g, " ")
  .replace(/[^a-z0-9\s]/g, " ")
  .replace(/\s+/g, " ")
  .trim();

function hasPhrase(text, phrase) {
  const p = normalize(phrase);
  return p && (" " + text + " ").includes(" " + p + " ");
}

// INGREDIENT DICTIONARY
const DAIRY = [
  "melk", "koemelk", "volle melk", "magere melk",
  "halfvolle melk", "melkpoeder", "melkbestanddelen",
  "melk bestanddelen", "melkeiwit", "melkeiwitten",
  "melkvet", "melksuiker", "wei", "weipoeder",
  "weieiwit", "wei eiwit", "wei isolaat",
  "wei concentraat", "whey", "whey powder",
  "whey protein", "milk", "milk powder",
  "skimmed milk powder", "whole milk powder",
  "milk solids", "milk protein", "milk fat",
  "caseine", "casein", "caseinate", "caseinaat",
  "sodium caseinate", "calcium caseinate",
  "natriumcaseinaat", "calciumcaseinaat",
  "lactose", "lactalbumine", "lactoglobuline",
  "lactose monohydrate",
  "boter", "roomboter", "botervet",
  "boterolie", "boterpoeder", "ghee",
  "butter", "butter oil", "butterfat",
  "clarified butter", "room", "slagroom",
  "zure room", "creme fraiche",
  "cream", "sour cream",
  "kaas", "kaaspoeder", "kwark",
  "plattekaas", "yoghurt", "yogurt",
  "yoghurtpoeder", "kefir",
  "lait", "lait en poudre", "lait ecreme",
  "proteines de lait", "matiere grasse laitiere",
  "lactoserum", "poudre de lactoserum",
  "beurre", "beurre concentre",
  "creme", "fromage", "yaourt",
  "melkchocolade", "chocolademelk",
  "melkchocoladepoeder", "karnemelk",
  "karnemelkpoeder", "gecondenseerde melk",
  "geevaporeerde melk", "koffiemelk",
  "melkextract", "droge melkbestanddelen",
  "gehydrolyseerd melkeiwit",
  "weipermeaat", "gedemineraliseerd weipoeder",
  "zoete wei", "zure wei",
  "kaliumcaseinaat", "lactoferrine",
  "melkboter", "boterconcentraat",
  "geklaarde boter", "roompoeder",
  "koffieroom", "smeerkaas",
  "vla", "wrongel", "pudding",
  "melkaroma", "boteraroma",
  "roomaroma", "kaasaroma",
  "milk chocolate", "condensed milk",
  "evaporated milk", "dried milk",
  "buttermilk", "milkfat", "milkfat powder",
  "dairy cream", "whey isolate",
  "whey concentrate", "whey protein concentrate",
  "lactoglobulin", "lactalbumin",
  "milk derivative", "cheese powder",
  "chocolat au lait", "chocolat lait",
  "poudre de lait", "lait entier",
  "lait ecreme en poudre",
  "proteine de lait",
  "lactoserum en poudre",
  "babeurre", "beurre de lait",
  "matiere grasse du lait",
  "creme de lait", "poudre de fromage"
];

const NON_DAIRY_EXCEPTIONS = [
  "cacaoboter", "cocoa butter",
  "beurre de cacao", "kokosmelk",
  "coconut milk", "lait de coco",
  "amandelmelk", "almond milk",
  "havermelk", "oat milk",
  "melkzuur", "lactic acid",
  "acide lactique", "melkzuurbacterien",
  "cocoa mass", "cacaomassa",
  "cocoa powder", "cacaopoeder",
  "coconut cream", "creme de coco",
  "cocosroom", "kokosroom",
  "oat cream", "soy cream",
  "soja room", "cashew cream",
  "almond butter", "peanut butter",
  "pindakaas", "notenboter",
  "shea butter", "kariteboter",
  "beurre de karite"
];

const PRECAUTION_PHRASES = [
  "kan melk bevatten",
  "kan sporen van melk bevatten",
  "kan sporen bevatten van melk",
  "may contain milk",
  "may contain traces of milk",
  "may contain traces of dairy",
  "peut contenir du lait",
  "peut contenir des traces de lait",
  "traces eventuelles de lait",
  "sporen van melk"
];

const NEGATION_PHRASES = [
  "zonder melk", "melkvrij",
  "vrij van melk", "bevat geen melk",
  "milk free", "dairy free",
  "contains no milk", "no milk ingredients",
  "sans lait", "sans produits laitiers"
];

const INGREDIENT_HEADERS = [
  "ingredienten", "ingredients",
  "ingredient", "ingredientenlijst",
  "ingredient list", "ingredientes",
  "composition"
];

function eraseExactPhrase(text, phrase) {
  const p = normalize(phrase);
  if (!p) return text;
  return (" " + text + " ")
    .replaceAll(" " + p + " ", " ")
    .trim();
}

function classifyIngredients(raw, confidence) {
  const text = normalize(raw);
  const words = text.split(" ").filter(Boolean);
  let scan = text;

  // Remove known non-dairy words and negations.
  for (const phrase of NON_DAIRY_EXCEPTIONS) {
    scan = eraseExactPhrase(scan, phrase);
  }

  for (const phrase of PRECAUTION_PHRASES) {
    scan = eraseExactPhrase(scan, phrase);
  }

  for (const phrase of NEGATION_PHRASES) {
    scan = eraseExactPhrase(scan, phrase);
  }

  scan = scan.replace(
    /(?:kan sporen van|kan sporen bevatten van|may contain traces of|may contain|peut contenir des traces de|peut contenir)\s+(?:[a-z]+\s+){0,12}(?:melk|milk|lait)(?:\s|$)/g,
    " "
  );

  const hits = DAIRY.filter(term => hasPhrase(scan, term));

  if (hits.length) return "no";

  if (words.length < 8 || text.length < 45) {
    return "unknown";
  }

  if (Number.isFinite(confidence) && confidence < 50) {
    return "unknown";
  }

  const hasHeader = INGREDIENT_HEADERS.some(
    h => hasPhrase(text, h)
  );

  if (!hasHeader) return "unknown";

  return "yes";
}

// RESULTS
function resetResult() {
  $("result").hidden = true;
}

function showResult(title, negative = false) {
  $("result-heading").textContent = title;
  $("result").classList.toggle("negative", negative);
  $("result").hidden = false;

  $("result").scrollIntoView({
    behavior: "smooth",
    block: "nearest"
  });
}

// MODEL LABELS
function mapClassName(label) {
  const n = normalize(label);

  if (
    n.includes("no bar detected") ||
    n.includes("geen reep gedetecteerd")
  ) return "absent";

  if (
    n.includes("not tinne proof") ||
    n.includes("not proof") ||
    n.includes("niet tinne proof") ||
    n.includes("non tinne proof")
  ) return "no";

  if (
    n.includes("tinne proof") ||
    n === "proof" ||
    n.includes("tinneproof")
  ) return "yes";

  return null;
}

// LOAD TEACHABLE MACHINE MODEL
async function loadChocolateModel() {
  try {
    if (!window.tmImage) {
      throw new Error("Image recognition library unavailable");
    }

    chocolateModel = await tmImage.load(
      MODEL_BASE + "model.json",
      MODEL_BASE + "metadata.json"
    );

    const labels = chocolateModel.getClassLabels();

    const unknownLabels = labels.filter(
      label => !mapClassName(label)
    );

    if (unknownLabels.length) {
      throw new Error("Unknown model classes");
    }

    $("bar-status").textContent = "Ready.";
  } catch (error) {
    console.error(error);
    chocolateModel = null;
    $("bar-status").textContent = "Model unavailable.";
  }
}

// SCAN CHOCOLATE WRAPPER
async function predictBar(source) {
  resetResult();

  if (!chocolateModel) {
    showResult("SCAN AGAIN");
    return;
  }

  $("bar-status").textContent = "Scanning...";

  try {
    const predictions = await chocolateModel.predict(
      source, false
    );

    predictions.sort(
      (a, b) => b.probability - a.probability
    );

    const best = predictions[0];
    const second = predictions[1];

    if (!best) {
      showResult("SCAN AGAIN");
      return;
    }

    const uncertain =
      best.probability < MIN_MODEL_CONFIDENCE ||
      (second &&
        best.probability - second.probability < 0.2);

    if (uncertain) {
      showResult("SCAN AGAIN");
      return;
    }

    const result = mapClassName(best.className);

    if (result === "yes") {
      showResult("TINNE PROOF");
    } else if (result === "no") {
      showResult("NOT TINNE PROOF", true);
    } else if (result === "absent") {
      showResult("NO BAR DETECTED");
    } else {
      showResult("SCAN AGAIN");
    }
  } catch (error) {
    console.error(error);
    showResult("SCAN AGAIN");
  } finally {
    $("bar-status").textContent = "Ready.";
  }
}

// CAMERA FOR WRAPPER
async function startCamera() {
  resetResult();

  if (!navigator.mediaDevices?.getUserMedia) {
    $("bar-status").textContent = "Camera unavailable.";
    return;
  }

  try {
    await stopCamera();

    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });

    const video = $("bar-video");
    video.srcObject = stream;
    await video.play();

    $("camera-placeholder").hidden = true;
    $("camera-start").hidden = true;
    $("camera-scan").hidden = false;
    $("camera-scan").disabled = false;
    $("camera-stop").hidden = false;

    $("bar-status").textContent = "Camera ready.";
  } catch (error) {
    console.error(error);
    $("bar-status").textContent = "Camera access failed.";
  }
}

async function stopCamera() {
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
    stream = null;
  }

  $("bar-video").srcObject = null;
  $("camera-placeholder").hidden = false;
  $("camera-start").hidden = false;
  $("camera-scan").hidden = true;
  $("camera-scan").disabled = true;
  $("camera-stop").hidden = true;
}

// LOAD IMAGE
function loadPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not load photo"));
    };

    img.src = url;
  });
}

// WRAPPER PHOTO UPLOAD
async function scanBarUpload(file) {
  if (!file) return;

  try {
    const image = await loadPhoto(file);
    await predictBar(image);
  } catch (error) {
    console.error(error);
    showResult("SCAN AGAIN");
  }
}

// IMPROVE LABEL IMAGE
async function improveLabelImage(file) {
  const img = await loadPhoto(file);
  const canvas = document.createElement("canvas");

  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  const targetWidth = Math.min(
    2200,
    Math.max(width, 1500)
  );

  const scale = targetWidth / width;

  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);

  const ctx = canvas.getContext("2d", {
    willReadFrequently: true
  });

  if (!ctx) throw new Error("Image unavailable");

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const frame = ctx.getImageData(
    0, 0, canvas.width, canvas.height
  );

  const pixels = frame.data;

  for (let i = 0; i < pixels.length; i += 4) {
    const grey =
      0.299 * pixels[i] +
      0.587 * pixels[i + 1] +
      0.114 * pixels[i + 2];

    const adjusted = Math.max(
      0,
      Math.min(255, (grey - 128) * 1.24 + 128)
    );

    pixels[i] = adjusted;
    pixels[i + 1] = adjusted;
    pixels[i + 2] = adjusted;
  }

  ctx.putImageData(frame, 0, 0);
  return canvas;
}

// LABEL PREVIEW
function showLabelPhoto(file) {
  if (labelPreviewUrl) {
    URL.revokeObjectURL(labelPreviewUrl);
  }

  labelPreviewUrl = URL.createObjectURL(file);
  $("label-preview").src = labelPreviewUrl;
  $("label-preview-wrap").hidden = false;
  resetResult();
}

function setLabelBusy(busy) {
  labelScanning = busy;
  $("label-upload").disabled = busy;
  $("label-camera-start").disabled = busy;
  $("label-camera-capture").disabled = busy;
}

// INGREDIENT CAMERA
async function startLabelCamera() {
  resetResult();

  if (!navigator.mediaDevices?.getUserMedia) {
    $("label-status").textContent = "Camera unavailable.";
    return;
  }

  try {
    await stopLabelCamera();

    labelStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });

    const video = $("label-video");
    video.srcObject = labelStream;
    await video.play();

    $("label-camera-frame").hidden = false;
    $("label-idle-frame").hidden = true;
    $("label-camera-start").hidden = true;
    $("label-camera-capture").hidden = false;
    $("label-camera-stop").hidden = false;

    $("label-status").textContent = "Camera ready.";
  } catch (error) {
    console.error(error);
    $("label-status").textContent = "Camera access failed.";
  }
}

async function stopLabelCamera() {
  if (labelStream) {
    labelStream.getTracks().forEach(track => track.stop());
    labelStream = null;
  }

  $("label-video").srcObject = null;
  $("label-camera-frame").hidden = true;
  $("label-idle-frame").hidden = false;
  $("label-camera-start").hidden = false;
  $("label-camera-capture").hidden = true;
  $("label-camera-stop").hidden = true;
}

// TAKE INGREDIENT PHOTO
async function captureLabelPhoto() {
  const video = $("label-video");

  if (!labelStream || video.readyState < 2 || labelScanning) {
    return;
  }

  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  if (!canvas.width || !canvas.height) return;

  canvas.getContext("2d").drawImage(video, 0, 0);

  const blob = await new Promise(resolve =>
    canvas.toBlob(resolve, "image/jpeg", 0.93)
  );

  if (!blob) return;

  const file = new File(
    [blob],
    `ingredients-${Date.now()}.jpg`,
    { type: "image/jpeg" }
  );

  await stopLabelCamera();
  showLabelPhoto(file);
  await scanLabel(file);
}

// OCR INGREDIENT SCAN
async function scanLabel(file) {
  if (!file || labelScanning) return;

  setLabelBusy(true);
  resetResult();
  $("label-status").textContent = "Scanning...";

  try {
    if (!window.Tesseract) {
      throw new Error("OCR unavailable");
    }

    const image = await improveLabelImage(file);

    if (!ocrWorker) {
      ocrWorker = await Tesseract.createWorker(
        ["nld", "fra", "eng"],
        1
      );
    }

    const { data } = await ocrWorker.recognize(image);

    const result = classifyIngredients(
      data.text || "",
      data.confidence
    );

    if (result === "yes") {
      showResult("TINNE PROOF");
    } else if (result === "no") {
      showResult("NOT TINNE PROOF", true);
    } else {
      showResult("SCAN AGAIN");
    }
  } catch (error) {
    console.error(error);
    showResult("SCAN AGAIN");
  } finally {
    setLabelBusy(false);
    $("label-status").textContent = "Ready.";
  }
}

// SWITCH BETWEEN SCAN MODES
function chooseMode(mode) {
  resetResult();

  const bar = mode === "bar";

  $("bar-panel").hidden = !bar;
  $("label-panel").hidden = bar;

  $("mode-bar").classList.toggle("active", bar);
  $("mode-label").classList.toggle("active", !bar);

  $("mode-bar").setAttribute("aria-pressed", String(bar));
  $("mode-label").setAttribute("aria-pressed", String(!bar));

  if (bar) {
    stopLabelCamera();
  } else {
    stopCamera();
  }
}

// BUTTON EVENTS
$("mode-bar").addEventListener("click", () => chooseMode("bar"));
$("mode-label").addEventListener("click", () => chooseMode("label"));

$("camera-start").addEventListener("click", startCamera);
$("camera-stop").addEventListener("click", stopCamera);

$("camera-scan").addEventListener("click", () => {
  const video = $("bar-video");

  if (video.readyState >= 2) {
    predictBar(video);
  }
});

$("bar-upload").addEventListener("change", async event => {
  const file = event.target.files?.[0];
  if (file) await scanBarUpload(file);
  event.target.value = "";
});

$("label-upload").addEventListener("change", async event => {
  const file = event.target.files?.[0];

  if (file) {
    showLabelPhoto(file);
    await scanLabel(file);
  }

  event.target.value = "";
});

$("label-camera-start").addEventListener("click", startLabelCamera);
$("label-camera-capture").addEventListener("click", captureLabelPhoto);
$("label-camera-stop").addEventListener("click", stopLabelCamera);

// CLEAN UP CAMERA RESOURCES
window.addEventListener("pagehide", () => {
  if (stream) {
    stream.getTracks().forEach(track => track.stop());
  }

  if (labelStream) {
    labelStream.getTracks().forEach(track => track.stop());
  }

  if (labelPreviewUrl) {
    URL.revokeObjectURL(labelPreviewUrl);
  }

  if (ocrWorker) {
    ocrWorker.terminate();
  }
});

// INITIALIZE
loadChocolateModel();
