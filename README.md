# [Project Title]

> Fundamentals Pipeline assignment — Technology-Driven Design, University of Antwerp

## 1. Component / Challenge Chosen
This project aims to help people identify chocolate bars that contain cow's milk-derived ingredients. It combines packaging recognition using a custom-trained neural network with OCR-based ingredient analysis, providing a simple interface for users unfamiliar with ingredient terminology

## 2. Model Type: Teachable Machine or Roboflow
<!-- Delete the option you did not use. -->

- [ ] Teachable Machine
- [ ]Tesseract.js (voor OCR)

## 3. Model Files / API Details
<!--
Teachable Machine: export via "Export Model > Download my model" (TensorFlow.js
tab) and commit the three files (model.json, weights.bin, metadata.json) into
a /model folder in this repo — see the worksheet for exact steps. Point
MODEL_URL in script.js at "./model/". Keeping your own copy means your
interface doesn't depend on Google's hosting staying up.


- Model files location: `/model` (Teachable Machine) 

## 4. Known Limitations
<!--
Image Recognition
The image recognition model has limited reliability when distinguishing chocolate bars containing cow's milk from those without it. Chocolate packaging is primarily designed around branding and marketing, meaning there are no consistent visual characteristics that indicate whether a product contains milk.
Additionally, the training dataset was imbalanced, with significantly more images in the Not Tinne Proof class than in the Tinne Proof class. This may have introduced a bias towards the larger class, making milk-free chocolate bars more difficult to recognise.
OCR-Based Ingredient Recognition
To address these limitations, an OCR-based ingredient scanner was added. Instead of relying on packaging appearance, this feature reads the ingredient list and checks for cow's milk-derived ingredients. Initial testing has shown promising results.
However, some limitations remain:
Language support: The scanner currently supports Dutch, French and English. Ingredients written in other languages may not be recognised correctly.
Print and image quality: Small, blurry, poorly printed or low-contrast ingredient lists can reduce text recognition accuracy.
Recognition errors: OCR may occasionally misread or overlook ingredients, potentially leading to incorrect classifications.
Although OCR provides a more direct approach than packaging recognition, the application remains a prototype and cannot guarantee that a chocolate bar is free from cow's milk allergens.
-
-

## 5. Screenshot / GIF
<!-- Add an image or GIF of the app running and reference it here. -->
<img width="738" height="1600" alt="WhatsApp Image 2026-12-13 at 15 08 30 (1)" src="https://github.com/user-attachments/assets/eccd6893-bf2e-4544-97be-7174b3559f56" />
<img width="738" height="1600" alt="WhatsApp Image 2026-12-13 at 15 08 30" src="https://github.com/user-attachments/assets/e2ae6c4f-4d9d-45c6-844f-ca455243492b" />


![demo](./demo.gif)

## 6. Live Demo (GitHub Pages)

**Live link:** [https://<username>.github.io/<repo-name>/](https://tinneverhelst321.github.io/chocolat-bar-check-00/)

## 7. Feedback & Iteration
<!--
**Who I tested with:**  
I mainly tested the prototype with my stepdad, who goes grocery shopping every week, and later with other family members. They tested the scanner during their regular supermarket visits. The Sinterklaas period was particularly convenient, as stores had a large variety of chocolate products available.

**What I was checking (hypothesis):**  
I wanted to see whether expanding the image recognition dataset would improve accuracy, whether the OCR scanner could correctly identify milk-related ingredients, and whether the interface was intuitive enough to use while shopping.

**What I learned:**  
The initial image recognition dataset was too limited. Even after collecting additional packaging images from three more supermarkets, the model mainly recognised products it had already been trained on rather than actually determining whether they were Tinne Proof. The first OCR version also produced too many uncertain or incorrect results because the ingredient detection rules were incomplete. For example, statements such as "may contain traces of milk" were not always interpreted correctly. Finally, the interface contained too much technical information, making the scanning process unnecessarily complicated.

**What I changed as a result:**  
I expanded the image recognition dataset with photos from additional supermarkets, although its fundamental limitations remained. For the OCR scanner, I extended the ingredient dictionary and improved the interpretation of precautionary statements. I also simplified the interface, introduced a more intuitive mobile camera interaction and removed unnecessary technical feedback. The final version focuses on displaying a clear Tinne Proof or Not Tinne Proof result, with a retry option when recognition is uncertain.
-->

**Who I tested with:**
**What I was checking (hypothesis):**
**What I learned:**
**What I changed as a result:**

## 8. Development Notes (optional)
<!-- If you vibe-coded this with an LLM (e.g. Claude Code), briefly note what worked, what it got wrong, and how you fixed it. -->

## 9. Add yourself to the class gallery

Once this repo is live, submit a pull request to the class gallery repo
adding your entry — see its `CONTRIBUTING.md` for the (browser-only,
no local git needed) steps. This is how the instructor and the rest of
the class find your project.

## Repository Structure

```
├── index.html
├── style.css
├── script.js
├── images/              # one subfolder per class — see note below
│   ├── tinne proof
│   ├── not tinne proof
│   └── not recognized 
├── demo.gif             # screenshot or short screen recording
└── README.md
```

**Storing and reloading your dataset:** at 224×224 (Teachable Machine's
working resolution), a typical photo compresses to roughly 15–30 KB, so
even a full set — 500 images × several classes — comes to well under
100 MB, comfortably inside GitHub's limits. Commit the real thing, one
subfolder per class (`images/part-7/`, `images/part-2/`, ...), not a
token sample.

This is for *reloading*, not browsing — Teachable Machine sessions
don't persist once you close the tab, so this folder is how you get
your curated classes back into TM later to retrain:

1. On the repo's GitHub page, **Code → Download ZIP** (downloads
   everything at once — GitHub has no way to grab a single subfolder,
   but the whole repo is small enough that this doesn't matter).
2. Unzip locally.
3. In Teachable Machine, per class: click **Upload**, then select all
   files in that class's subfolder at once (multi-select or drag the
   whole folder's contents in) — not one at a time.

If you'll be reloading repeatedly (adding images over the semester,
retraining more than once), clone the repo instead of re-downloading
each time — **GitHub Desktop → Clone repository**, no command line
needed. Add new photos to the right subfolder, commit, and the same
local folder is always current for the next TM upload.

If a single class folder grows past ~1,000 files, GitHub's own folder
view in the browser gets sluggish (not a size limit, just a UI one) —
worth knowing, not worth avoiding.
