"use strict";

// EXPERIMENT CONFIGURATION

// analaysevragen in volgorde waarin ze worden getoond
const questions = [
    "Which activity(ies) are performed in batches?",
    "Which activity most frequently occurs as the start event of a case? Which activity most frequently occurs as the end event of a case?",
    "Which activities occur exclusively in cases with a relatively long throughput time?",
    "Is there a connection between the number of events per case and batching behavior of certain activities? If so, describe the connection.",
    "Which activity typically precedes 'send for credit collection'?",
    "In cases where both activities occur, does 'payment' typically occur before or after 'add penalty'?",
    "Consider only cases consisting of six or seven events. Between which two consecutive activities does the most time typically elapse?"
];

// vragen waarvoor een bijkomende definitie wordt getoond
const batchingQuestions = new Set([0,3]);

const batchingExplanation = 
  "Batching occurs when an activity is performed for a group of cases in a relatively short time span.";

// sleutel voor tijdelijke opslag
const storageKey = "dottedChartExperimentV1";

// hulpfunctie om HTML elementen te selecteren via hun ID
const $ = id => document.getElementById(id);

// EXPERIMENT STATE

// huidige toestand en antwoorden van de deelnemer bijhouden
let state = {
    participantId: "",
    currentIndex: 0,
    questionStart: null,
    responses: [],
    selectedLoad: null,
    draftAnswer: "",
    completed: false
};

// LOCAL STORAGE

// huidige experimentgegevens tijdelijk bewaren in de browser
function saveState() {
    localStorage.setItem(storageKey, JSON.stringify(state));
}

// eerder opgeslagen experimentgegevens herstellen bij herladen
function restoreState() {
    try {
        const saved = JSON.parse(localStorage.getItem(storageKey));

        if (
            saved &&
            typeof saved.participantId === "string" &&
            Array.isArray(saved.responses) &&
            Number.isInteger(saved.currentIndex) &&
            saved.currentIndex >= 0 &&
            saved.currentIndex <= questions.length
        ) {
            state = saved;
        }
    } catch (error) {
        console.warn("Could not restore experiment data.", error);
    }
}


// EXPERIMENT SECTIONS

// enkel het gewenste onderdeel van de experimentinterface tonen
function showSection(sectionId) {
    ["participantSetup", "questionInterface", "experimentComplete"]
        .forEach(id => {
            $(id).hidden = id !== sectionId;
        });
}


// MENTAL LOAD SCALE

// schaal van 1 tot 10 aanmaken en de geselecteerde score bijhouden
function renderMentalLoad() {
    const container = $("mentalLoadScale");

    // bestaande knoppen verwijderen
    container.replaceChildren();

    // slider aanmaken
    const slider = document.createElement("input");

    slider.type = "range";
    slider.min = "0";
    slider.max = "100";
    slider.step = "5";

    // de sliderstart visueel in het midden
    // maar er is nog geen antwoord geregistreerd
    slider.value = state.selectedLoad ?? 50;
    slider.className = "mentalLoadSlider";

    // geselecteerde waarde tonen
    const valueLabel = document.createElement("div");
    valueLabel.className = "mentalLoadValue";

    valueLabel.textContent =
      state.selectedLoad === null
        ? "Select a value"
        : `Selected value: ${state.selectedLoad}`;
    
    // waarde registreren wanneer de slider wordt aangepast
    slider.addEventListener("input", function() {
      state.selectedLoad = Number(this.value);

      valueLabel.textContent =
        `Selected value: ${state.selectedLoad}`;

      saveState();
    });

    container.appendChild(slider);
    container.appendChild(valueLabel);
}

// DISPLAY QUESTIONS

// huidige vraag, voortgang en antwoordvelden weergeven
function renderQuestion() {
    if(state.completed) {
        showSection("experimentComplete");
        return;
    }

    showSection("questionInterface");

    const index = state.currentIndex;
    const total = questions.length;

    // vraagnummer en voortgangsbalk bijwerken
    $("questionCounter").textContent =
        `Question ${index + 1} / ${total}`;
    
    $("progressFill").style.width =
    `${((index + 1) / total) * 100}%`;

    // vraagtekst en eventueel eerder ingevuld antwoord tonen
    $("questionHeading").textContent =
    `Question ${index + 1}`;

    $("questionText").textContent = questions[index];

    // definitie van batching enkel tonen bij relevante vragen
    const explanation = $("questionExplanation");

    if (batchingQuestions.has(index)) {
      explanation.textContent = batchingExplanation;
      explanation.hidden = false;
    } else {
      explanation.textContent = "";
      explanation.hidden = true;
    }

    $("questionAnswer").value = state.draftAnswer || "";

    // koptekst aanpassen bij laatste vraag
    $("nextQuestion").textContent =
    index === total - 1
      ? "Finish and export CSV"
      : "Next question";

    $("experimentMessage").textContent = "";

    renderMentalLoad();
}

// CSV FORMATTING

// waarden correct formatteren voor opslag in een CSV bestand
function csvValue(value) {
    const text = String(value ?? "");
    return '"' + text.replace(/"/g, '""') + '"';
}

// EXPORT RESULTS

// alle antwoorden van de deelnemer exporteren naar een CSV bestand
function exportCSV() {

    // kolommen die worden opgenomen in de export
    const columns = [
        "participant_id",
        "visualization_version",
        "question_number",
        "question",
        "answer",
        "mental_load",
        "question_start",
        "question_end",
        "duration_seconds",
        "duration_minutes"
    ];

    // CSV inhoud opbouwen met één rij per beantwoorde vraag
    const lines = [
        columns.join(","),
        ...state.responses.map(response =>
            columns.map(column => csvValue(response[column])).join(",")
        )
    ];

    const csvContent = "\uFEFF" + lines.join("\r\n");

    // CSV bestand aanmaken en download starten
    const blob = new Blob([csvContent], {
        type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `experiment_${state.participantId}.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    // tijdelijke downloadlink verwijderen
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}


// START EXPERIMENT

// nieuwe deelnemer registreren en eerste analysevraag starten
function startExperiment() {
  const id = $("participantId").value.trim();

  // controleren of participant ID geldig is
  if (!/^[A-Za-z0-9_]+$/.test(id)) {
    alert("Please enter a valid participant ID, e.g. P001.");
    return;
  }

  // experimentgegevens initialiseren
  state = {
    participantId: id,
    currentIndex: 0,
    questionStart: new Date().toISOString(),
    responses: [],
    selectedLoad: null,
    draftAnswer: "",
    completed: false
  };

  saveState();
  renderQuestion();
}


// NEXT QUESTION

// antwoord, mental load en tijdsregistratei van de huidige vraag opslaan
function nextQuestion() {
  const answer = $("questionAnswer").value.trim();

  // controleren of deelnemer antwoord heeft ingevuld
  if (!answer) {
    $("experimentMessage").textContent =
      "Please provide an answer before continuing.";
    return;
  }

  // controleren of een mental load score werd geselecteerd
  if (state.selectedLoad === null) {
    $("experimentMessage").textContent =
      "Please select your mental load rating.";
    return;
  }

  // eindtijd registreren en tijdsduur berekenen
  const end = new Date().toISOString();
  const start = state.questionStart;

  const duration =
    (new Date(end) - new Date(start)) / 1000;

// resultaten van de huidige vraag toevoegen
  state.responses.push({
    participant_id: state.participantId,
    visualization_version: "improved_D3",
    question_number: state.currentIndex + 1,
    question: questions[state.currentIndex],
    answer: answer,
    mental_load: state.selectedLoad,
    question_start: start,
    question_end: end,
    duration_seconds: duration.toFixed(2),
    duration_minutes: (duration / 60).toFixed(2)
  });

  // naar de volgende vraag gaan
  state.currentIndex++;

  // experiment afronden wanneer alle vragen zijn beantwoord
  if (state.currentIndex >= questions.length) {
    state.completed = true;
    state.draftAnswer = "";
    saveState();
    exportCSV();
    showSection("experimentComplete");
    return;
  }

  // beginmoment van de volgende vraag registreren
  state.questionStart = new Date().toISOString();

  // antwoord en mental load selectie opnieuw leegmaken
  state.selectedLoad = null;
  state.draftAnswer = "";

  saveState();
  renderQuestion();
}

// NEW PARTICIPANT

// experimentinterface opnieuw instellen voor de volgende deelnemer
function newParticipant() {
  if (!state.completed) {
    return;
  }

  // tijdelijk opgeslagen gegevens verwijderen
  localStorage.removeItem(storageKey);

  // pagina herladen zodat alle visualisatie-instellingen worden hersteld
  window.location.reload();
}


// RESET EXPERIMENT

// huidige experimentgegevens verwijderen en visualisatie resetten
function resetExperiment() {
  
  // bevestiging vragen om onbedoeld resetten te voorkomen
  const confirmed = window.confirm(
    "Are you sure you want to reset the experiment?" +
    "All locally stored responses for this participant will be lost."
  );

  if(!confirmed) {
    return;
  }

  // tijdelijk opgeslagen gegevens verwijderen
  localStorage.removeItem(storageKey);

  // pagina herladen om de visualisatie en vragen te resette
  window.location.reload();
}

// EVENT LISTENERS

// experiment starten
$("startExperiment").addEventListener("click", startExperiment);

// huidige vraag indienen en doorgaan naar de volgende
$("nextQuestion").addEventListener("click", nextQuestion);


// CSV bestand opnieuw downloaden
$("downloadResults").addEventListener("click", exportCSV);

// experiment voorbereiden voor de volgende deelnemer
$("newParticipant").addEventListener("click", newParticipant);

// getypt antwoord tussentijds bewaren
$("questionAnswer").addEventListener("input", function() {
  state.draftAnswer = this.value;
  saveState();
});

// resetknop activeren
$("resetExperiment").addEventListener("click", resetExperiment);

// INITIALIZATION

// eerder opgeslagen gegevens ophalen
restoreState();

// juiste scherm tonen afhankelijk van de experimentstatus
if (state.participantId) {
  if (state.completed) {
    showSection("experimentComplete");
  } else {
    renderQuestion();
  }
} else {
  showSection("participantSetup");
}