"use strict";

const FALLBACK_DATASET = {
  currency: "INR",
  generatedFrom: "embedded fallback",
  scenarios: [
    {
      id: "sample-fly-ash-bricks",
      name: "Fly Ash Bricks 225x100x75 (Sample)",
      weightPerPiece: 3.35,
      rows: [
        { material: "Dust", qty: 500, rate: 0.48, amount: 240 },
        { material: "6MM", qty: 280, rate: 0.48, amount: 134.4 },
        { material: "10MM", qty: 50, rate: 0.5, amount: 25 },
        { material: "CEMENT", qty: 35, rate: 5.7, amount: 199.5 },
        { material: "Fly Ash", qty: 130, rate: 1.2, amount: 156 },
        { material: "Lime", qty: 0, rate: 1.35, amount: 0 }
      ]
    }
  ]
};

const APP_STATE_STORAGE_KEY = "pricing_app_state_v1";
const WORKSPACE_KEYS = ["A", "B", "C"];
const MIX_KEYS = ["C", "F"];
const PERSIST_DEBOUNCE_MS = 700;
const SYNC_SETTINGS = {
  strategy: "online",
  endpoint: "https://script.google.com/macros/s/AKfycbzYtDGzcChYBfVEdSpZLo_KY04xB1Xov7631wuwqTipE4xI49kiuT7_Pt-Z1fE9iDE0/exec",
  token: "",
  fallbackToLocal: true
};

const state = {
  dataset: null,
  activeWorkspace: "A",
  persistTimerId: null,
  workspaces: {
    A: createWorkspace(),
    B: createWorkspace(),
    C: createWorkspace()
  }
};

const ui = {};

document.addEventListener("DOMContentLoaded", init);

async function init() {
  mapUi();
  bindEvents();
  await loadDataset();
  await restorePersistedAppState();
  render();
}

function mapUi() {
  ui.scenarioSelect = document.getElementById("scenarioSelect");
  ui.tablePanel = document.getElementById("tablePanel");
  ui.tableBody = document.getElementById("tableBody");
  ui.metricsPanel = document.getElementById("metricsPanel");
  ui.statusMessage = document.getElementById("statusMessage");
  ui.resetButton = document.getElementById("resetButton");
  ui.exportButton = document.getElementById("exportButton");
  ui.workspaceButtons = Array.from(document.querySelectorAll(".scenario-tab"));

  ui.workspaceAName = document.getElementById("workspaceAName");
  ui.workspaceADiff = document.getElementById("workspaceADiff");
  ui.workspaceBName = document.getElementById("workspaceBName");
  ui.workspaceBDiff = document.getElementById("workspaceBDiff");
  ui.workspaceCName = document.getElementById("workspaceCName");
  ui.workspaceCDiff = document.getElementById("workspaceCDiff");
  ui.weightMetricCard = document.getElementById("weightMetricCard");
  ui.weightInput = document.getElementById("weightInput");
  ui.weightOriginal = document.getElementById("weightOriginal");
  ui.batchQtyOriginal = document.getElementById("batchQtyOriginal");
  ui.batchQtyModified = document.getElementById("batchQtyModified");
  ui.batchQtyDifference = document.getElementById("batchQtyDifference");
  ui.piecesOriginal = document.getElementById("piecesOriginal");
  ui.piecesModified = document.getElementById("piecesModified");
  ui.piecesDifference = document.getElementById("piecesDifference");
  ui.rmOriginal = document.getElementById("rmOriginal");
  ui.rmModified = document.getElementById("rmModified");
  ui.rmDifference = document.getElementById("rmDifference");

  ui.mixBreakdownPanel = document.getElementById("mixBreakdownPanel");
  ui.cMixTableBody = document.getElementById("cMixTableBody");
  ui.fMixTableBody = document.getElementById("fMixTableBody");
  ui.cMixWeightInput = document.getElementById("cMixWeightInput");
  ui.fMixWeightInput = document.getElementById("fMixWeightInput");

  ui.cMixTotalOriginal = document.getElementById("cMixTotalOriginal");
  ui.cMixTotalModified = document.getElementById("cMixTotalModified");
  ui.cMixTotalDifference = document.getElementById("cMixTotalDifference");
  ui.cMixBatchQty = document.getElementById("cMixBatchQty");
  ui.cMixPiecesOriginal = document.getElementById("cMixPiecesOriginal");
  ui.cMixPiecesModified = document.getElementById("cMixPiecesModified");
  ui.cMixCppOriginal = document.getElementById("cMixCppOriginal");
  ui.cMixCppModified = document.getElementById("cMixCppModified");

  ui.fMixTotalOriginal = document.getElementById("fMixTotalOriginal");
  ui.fMixTotalModified = document.getElementById("fMixTotalModified");
  ui.fMixTotalDifference = document.getElementById("fMixTotalDifference");
  ui.fMixBatchQty = document.getElementById("fMixBatchQty");
  ui.fMixPiecesOriginal = document.getElementById("fMixPiecesOriginal");
  ui.fMixPiecesModified = document.getElementById("fMixPiecesModified");
  ui.fMixCppOriginal = document.getElementById("fMixCppOriginal");
  ui.fMixCppModified = document.getElementById("fMixCppModified");

  ui.cfMixCostPerPieceOriginal = document.getElementById("cfMixCostPerPieceOriginal");
  ui.cfMixCostPerPieceModified = document.getElementById("cfMixCostPerPieceModified");
  ui.cfMixCostPerPieceDifference = document.getElementById("cfMixCostPerPieceDifference");
}

function bindEvents() {
  ui.scenarioSelect.addEventListener("change", onScenarioSelectChange);
  ui.tableBody.addEventListener("input", onTableInput);
  ui.cMixTableBody?.addEventListener("input", onTableInput);
  ui.fMixTableBody?.addEventListener("input", onTableInput);
  ui.weightInput.addEventListener("input", onWeightInput);
  ui.cMixWeightInput?.addEventListener("input", onMixWeightInput);
  ui.fMixWeightInput?.addEventListener("input", onMixWeightInput);
  ui.resetButton.addEventListener("click", onResetCurrentWorkspace);
  ui.exportButton.addEventListener("click", onExportEditedSheet);

  ui.workspaceButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const workspaceKey = button.dataset.workspace;
      if (!workspaceKey || workspaceKey === state.activeWorkspace) {
        return;
      }

      state.activeWorkspace = normalizeWorkspaceKey(workspaceKey);
      schedulePersistAppState();
      syncWorkspaceControls();
      render();
    });
  });
}

async function loadDataset() {
  if (window.__RECIPES_DATASET__) {
    try {
      applyDataset(window.__RECIPES_DATASET__);
      setStatus(`Loaded ${state.dataset.scenarios.length} scenarios from recipes-data.js`);
      return;
    } catch (error) {
      console.warn("recipes-data.js is present but invalid. Falling back to recipes.json.", error);
    }
  }

  try {
    const response = await fetch("./recipes.json", { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Failed to load recipes.json (${response.status})`);
    }

    const data = await response.json();
    applyDataset(data);
    setStatus(`Loaded ${state.dataset.scenarios.length} scenarios from recipes.json`);
  } catch (error) {
    applyDataset(FALLBACK_DATASET);
    setStatus("No local dataset could be loaded automatically. Showing fallback sample data.");
    console.warn(error);
  }
}

function applyDataset(rawData) {
  const normalizedData = normalizeDataset(rawData);
  if (!normalizedData.scenarios.length) {
    throw new Error("Dataset has no valid scenarios.");
  }

  state.dataset = deepFreeze(normalizedData);
  state.workspaces.A = createWorkspace();
  state.workspaces.B = createWorkspace();
  state.workspaces.C = createWorkspace();

  const firstId = state.dataset.scenarios[0].id;

  assignScenarioToWorkspace("A", firstId);
  assignScenarioToWorkspace("B", firstId);
  assignScenarioToWorkspace("C", firstId);

  if (!state.activeWorkspace) {
    state.activeWorkspace = "A";
  }

  populateScenarioOptions();
  syncWorkspaceControls();
}

function populateScenarioOptions() {
  ui.scenarioSelect.innerHTML = "";

  state.dataset.scenarios.forEach((scenario) => {
    const option = document.createElement("option");
    option.value = scenario.id;
    option.textContent = scenario.name;
    ui.scenarioSelect.appendChild(option);
  });
}

function createWorkspace() {
  return {
    scenarioId: null,
    scenarioName: "Not selected",
    originalRows: Object.freeze([]),
    editableRows: [],
    originalWeightPerPiece: 1,
    editableWeightPerPiece: 1,
    originalMixWeights: Object.freeze({}),
    editableMixWeights: {}
  };
}

function assignScenarioToWorkspace(workspaceKey, scenarioId) {
  const workspace = state.workspaces[workspaceKey];
  const scenario = getScenarioById(scenarioId);

  if (!workspace || !scenario) {
    return;
  }

  const originalRows = scenario.rows.map((row) => ({
    material: row.material,
    qty: row.qty,
    rate: row.rate,
    amount: row.amount
  }));

  workspace.scenarioId = scenario.id;
  workspace.scenarioName = scenario.name;
  workspace.originalRows = deepFreeze(originalRows.map((row) => Object.freeze({ ...row })));
  workspace.editableRows = originalRows.map((row) => ({ ...row }));

  const initialWeight = resolveInitialWeightPerPiece(scenario, originalRows);
  workspace.originalWeightPerPiece = roundValue(initialWeight, 6);
  workspace.editableWeightPerPiece = roundValue(initialWeight, 6);

  workspace.originalMixWeights = Object.freeze(resolveInitialMixWeights(scenario, originalRows));
  workspace.editableMixWeights = { ...workspace.originalMixWeights };
}

function getActiveWorkspace() {
  return state.workspaces[state.activeWorkspace];
}

function getScenarioById(id) {
  return state.dataset.scenarios.find((scenario) => scenario.id === id) || null;
}

function onScenarioSelectChange(event) {
  const selectedId = event.target.value;
  WORKSPACE_KEYS.forEach((workspaceKey) => {
    assignScenarioToWorkspace(workspaceKey, selectedId);
  });
  schedulePersistAppState();
  render();
}

function onTableInput(event) {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) {
    return;
  }

  const rowIndex = Number(target.dataset.rowIndex);
  const field = target.dataset.field;
  if (!Number.isInteger(rowIndex) || (field !== "qty" && field !== "rate")) {
    return;
  }

  const workspace = getActiveWorkspace();
  const editableRow = workspace.editableRows[rowIndex];
  if (!editableRow) {
    return;
  }

  const parsedValue = safeNumber(target.value);
  editableRow[field] = parsedValue;
  editableRow.amount = roundValue(editableRow.qty * editableRow.rate, 6);

  updateRowDom(rowIndex);
  updateSummary();
  updatePieceMetrics();
  updateMixBreakdown();
  updateWorkspaceOverview();
  schedulePersistAppState();
}

function onWeightInput(event) {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) {
    return;
  }

  const workspace = getActiveWorkspace();
  if (isCombinedMixWorkspace(workspace)) {
    return;
  }
  const parsedValue = safeNumber(target.value);
  workspace.editableWeightPerPiece = parsedValue > 0 ? roundValue(parsedValue, 6) : workspace.originalWeightPerPiece;
  updatePieceMetrics();
  updateMixBreakdown();
  schedulePersistAppState();
}

function onMixWeightInput(event) {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) {
    return;
  }

  const mixKey = stringOrEmpty(target.dataset.mix).trim().toUpperCase();
  const workspace = getActiveWorkspace();
  if (!MIX_KEYS.includes(mixKey) || !isCombinedMixWorkspace(workspace)) {
    return;
  }

  const originalMixWeight = toMaybeNumber(workspace.originalMixWeights[mixKey]) ?? 1;
  const parsedValue = safeNumber(target.value);
  workspace.editableMixWeights[mixKey] = parsedValue > 0 ? roundValue(parsedValue, 6) : roundValue(originalMixWeight, 6);

  updatePieceMetrics();
  updateMixBreakdown();
  schedulePersistAppState();
}

function onResetCurrentWorkspace() {
  const workspace = getActiveWorkspace();
  workspace.editableRows = workspace.originalRows.map((row) => ({ ...row }));
  workspace.editableWeightPerPiece = workspace.originalWeightPerPiece;
  workspace.editableMixWeights = { ...workspace.originalMixWeights };
  renderTable();
  updateSummary();
  updatePieceMetrics();
  updateMixBreakdown();
  updateWorkspaceOverview();
  schedulePersistAppState();
  setStatus(`${state.activeWorkspace} reset to original values.`);
}

function onExportEditedSheet() {
  const workspace = getActiveWorkspace();
  if (!workspace || !workspace.scenarioId) {
    setStatus("No scenario is available to export.");
    return;
  }

  if (typeof window.XLSX === "undefined") {
    setStatus("Export library is unavailable. Check internet access and try again.");
    return;
  }

  const totalOriginal = sumBy(workspace.originalRows, "amount");
  const totalModified = sumBy(workspace.editableRows, "amount");
  const totalDiff = totalModified - totalOriginal;
  const metrics = computePieceMetrics(workspace);
  const rows = [
    ["Product", workspace.scenarioName],
    ["Workspace", `Scenario ${state.activeWorkspace}`],
    [],
    [
      "Raw Material",
      "Original Qty",
      "Original Rate",
      "Original Amount",
      "Edited Qty",
      "Edited Rate",
      "Edited Amount",
      "Difference (Edited - Original)"
    ]
  ];

  workspace.originalRows.forEach((originalRow, index) => {
    const editableRow = workspace.editableRows[index];
    const diff = roundValue(editableRow.amount - originalRow.amount, 6);
    rows.push([
      originalRow.material,
      roundValue(originalRow.qty, 6),
      roundValue(originalRow.rate, 6),
      roundValue(originalRow.amount, 6),
      roundValue(editableRow.qty, 6),
      roundValue(editableRow.rate, 6),
      roundValue(editableRow.amount, 6),
      diff
    ]);
  });

  rows.push([]);
  rows.push(["Total Original", roundValue(totalOriginal, 6)]);
  rows.push(["Total Modified", roundValue(totalModified, 6)]);
  rows.push(["Total Difference", roundValue(totalDiff, 6)]);
  rows.push([]);
  rows.push(["Weight/Piece (KG) Original", roundValue(metrics.originalWeightPerPiece, 6)]);
  rows.push(["Weight/Piece (KG) Edited", roundValue(metrics.modifiedWeightPerPiece, 6)]);
  rows.push(["No of Pieces Original", roundValue(metrics.originalPieces, 6)]);
  rows.push(["No of Pieces Edited", roundValue(metrics.modifiedPieces, 6)]);
  rows.push(["No of Pieces Difference", roundValue(metrics.piecesDiff, 6)]);
  rows.push(["RM Cost/Piece Original", roundValue(metrics.originalRmCostPerPiece, 6)]);
  rows.push(["RM Cost/Piece Edited", roundValue(metrics.modifiedRmCostPerPiece, 6)]);
  rows.push(["RM Cost/Piece Difference", roundValue(metrics.rmCostPerPieceDiff, 6)]);

  const worksheet = XLSX.utils.aoa_to_sheet(rows);
  worksheet["!cols"] = [
    { wch: 28 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
    { wch: 22 }
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, toExcelSheetName(workspace.scenarioName, state.activeWorkspace));

  const fileName = `${slugify(workspace.scenarioName)}-scenario-${state.activeWorkspace.toLowerCase()}-${timestampForFile()}.xlsx`;
  XLSX.writeFile(workbook, fileName);
  setStatus(`Exported edited sheet: ${fileName}`);
}

function render() {
  syncWorkspaceControls();
  syncLayoutForWorkspace();
  renderActivePricingTables();
  updateSummary();
  updatePieceMetrics();
  updateMixBreakdown();
  updateWorkspaceOverview();
}

async function restorePersistedAppState() {
  try {
    const parsed = await loadPersistedState();
    if (!parsed || typeof parsed !== "object") {
      return;
    }

    const requestedScenarioId = stringOrEmpty(parsed.selectedScenarioId).trim();
    const selectedScenarioId = resolvePersistedScenarioId(requestedScenarioId);
    const scenario = getScenarioById(selectedScenarioId);
    if (requestedScenarioId && !scenario) {
      return;
    }

    if (scenario) {
      WORKSPACE_KEYS.forEach((workspaceKey) => {
        assignScenarioToWorkspace(workspaceKey, scenario.id);
      });
    }

    const savedWorkspaces = parsed.workspaces && typeof parsed.workspaces === "object" ? parsed.workspaces : {};
    WORKSPACE_KEYS.forEach((workspaceKey) => {
      applySavedWorkspaceEdits(workspaceKey, savedWorkspaces[workspaceKey]);
    });

    state.activeWorkspace = normalizeWorkspaceKey(parsed.activeWorkspace);
  } catch (error) {
    console.warn("Could not restore persisted app state.", error);
  }
}

async function loadPersistedState() {
  const wantsOnline = hasOnlineSyncConfig();
  if (wantsOnline) {
    try {
      const onlineState = await loadAppStateOnline();
      if (onlineState) {
        return onlineState;
      }
    } catch (error) {
      console.warn("Online state load failed.", error);
    }
  }

  if (SYNC_SETTINGS.strategy === "local" || SYNC_SETTINGS.fallbackToLocal || !wantsOnline) {
    return loadAppStateFromLocalStorage();
  }

  return null;
}

function loadAppStateFromLocalStorage() {
  try {
    const raw = window.localStorage.getItem(APP_STATE_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch (error) {
    console.warn("Local state load failed.", error);
    return null;
  }
}

function saveAppStateToLocalStorage(payload) {
  try {
    window.localStorage.setItem(APP_STATE_STORAGE_KEY, JSON.stringify(payload));
  } catch (error) {
    console.warn("Local state save failed.", error);
  }
}

function hasOnlineSyncConfig() {
  return (
    SYNC_SETTINGS.strategy !== "local" &&
    Boolean(stringOrEmpty(SYNC_SETTINGS.endpoint).trim())
  );
}

function applySavedWorkspaceEdits(workspaceKey, savedWorkspace) {
  if (!savedWorkspace || typeof savedWorkspace !== "object") {
    return;
  }

  const workspace = state.workspaces[workspaceKey];
  if (!workspace || !workspace.originalRows.length) {
    return;
  }

  const editableRowsByMaterial = new Map(
    Array.isArray(savedWorkspace.editableRows)
      ? savedWorkspace.editableRows
          .map((row) => ({
            material: stringOrEmpty(row?.material).trim(),
            qty: roundValue(safeNumber(row?.qty), 6),
            rate: roundValue(safeNumber(row?.rate), 6)
          }))
          .filter((row) => Boolean(row.material))
          .map((row) => [row.material, row])
      : []
  );

  workspace.editableRows = workspace.originalRows.map((row) => {
    const savedRow = editableRowsByMaterial.get(row.material);
    const qty = savedRow ? savedRow.qty : row.qty;
    const rate = savedRow ? savedRow.rate : row.rate;
    return {
      material: row.material,
      qty,
      rate,
      amount: roundValue(qty * rate, 6)
    };
  });

  const savedWeight = toMaybeNumber(savedWorkspace.editableWeightPerPiece);
  workspace.editableWeightPerPiece =
    savedWeight != null && savedWeight > 0 ? roundValue(savedWeight, 6) : workspace.originalWeightPerPiece;

  workspace.editableMixWeights = { ...workspace.originalMixWeights };
  const savedMixWeights = savedWorkspace.editableMixWeights;
  if (savedMixWeights && typeof savedMixWeights === "object") {
    MIX_KEYS.forEach((mixKey) => {
      if (!(mixKey in workspace.editableMixWeights)) {
        return;
      }

      const savedMixWeight = toMaybeNumber(savedMixWeights[mixKey]);
      if (savedMixWeight != null && savedMixWeight > 0) {
        workspace.editableMixWeights[mixKey] = roundValue(savedMixWeight, 6);
      }
    });
  }
}

function schedulePersistAppState() {
  if (state.persistTimerId != null) {
    window.clearTimeout(state.persistTimerId);
  }

  state.persistTimerId = window.setTimeout(() => {
    state.persistTimerId = null;
    void persistAppStateNow();
  }, PERSIST_DEBOUNCE_MS);
}

async function persistAppStateNow() {
  const payload = createPersistPayload();
  const wantsOnline = hasOnlineSyncConfig();
  let onlineSaved = false;

  if (wantsOnline) {
    try {
      await saveAppStateOnline(payload);
      onlineSaved = true;
    } catch (error) {
      console.warn("Online state save failed.", error);
    }
  }

  if (SYNC_SETTINGS.strategy === "local" || SYNC_SETTINGS.fallbackToLocal || !onlineSaved) {
    saveAppStateToLocalStorage(payload);
  }
}

function createPersistPayload() {
  return {
    activeWorkspace: normalizeWorkspaceKey(state.activeWorkspace),
    selectedScenarioId: state.workspaces.A?.scenarioId || "",
    workspaces: {
      A: getWorkspaceSnapshot("A"),
      B: getWorkspaceSnapshot("B"),
      C: getWorkspaceSnapshot("C")
    }
  };
}

async function loadAppStateOnline() {
  const endpoint = stringOrEmpty(SYNC_SETTINGS.endpoint).trim();
  const token = stringOrEmpty(SYNC_SETTINGS.token).trim();
  if (!endpoint) {
    return null;
  }

  const url = new URL(endpoint);
  url.searchParams.set("action", "load");
  if (token) {
    url.searchParams.set("token", token);
  }

  const response = await fetch(url.toString(), {
    method: "GET",
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`Online load failed (${response.status})`);
  }

  const result = await parseJsonSafely(response);
  if (!result) {
    throw new Error("Online load returned invalid JSON");
  }
  if (result.ok !== true) {
    throw new Error(stringOrEmpty(result.error) || "Online load rejected");
  }

  return result.state && typeof result.state === "object" ? result.state : null;
}

async function saveAppStateOnline(payload) {
  const endpoint = stringOrEmpty(SYNC_SETTINGS.endpoint).trim();
  const token = stringOrEmpty(SYNC_SETTINGS.token).trim();
  if (!endpoint) {
    return;
  }

  const body = new URLSearchParams();
  body.set("action", "save");
  if (token) {
    body.set("token", token);
  }
  body.set("state", JSON.stringify(payload));

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"
    },
    body: body.toString(),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`Online save failed (${response.status})`);
  }

  const result = await parseJsonSafely(response);
  if (result && result.ok === false) {
    throw new Error(stringOrEmpty(result.error) || "Online save rejected");
  }
}

function getWorkspaceSnapshot(workspaceKey) {
  const workspace = state.workspaces[workspaceKey];
  if (!workspace || !workspace.scenarioId) {
    return {
      scenarioId: "",
      editableWeightPerPiece: 0,
      editableMixWeights: {},
      editableRows: []
    };
  }

  return {
    scenarioId: workspace.scenarioId,
    editableWeightPerPiece: roundValue(workspace.editableWeightPerPiece, 6),
    editableMixWeights: MIX_KEYS.reduce((accumulator, mixKey) => {
      const mixWeight = toMaybeNumber(workspace.editableMixWeights[mixKey]);
      if (mixWeight != null && mixWeight > 0) {
        accumulator[mixKey] = roundValue(mixWeight, 6);
      }
      return accumulator;
    }, {}),
    editableRows: workspace.editableRows.map((row) => ({
      material: row.material,
      qty: roundValue(row.qty, 6),
      rate: roundValue(row.rate, 6)
    }))
  };
}

function normalizeWorkspaceKey(key) {
  return WORKSPACE_KEYS.includes(key) ? key : "A";
}

function syncWorkspaceControls() {
  const activeWorkspace = getActiveWorkspace();

  ui.workspaceButtons.forEach((button) => {
    const isActive = button.dataset.workspace === state.activeWorkspace;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-selected", String(isActive));
  });

  if (activeWorkspace.scenarioId) {
    ui.scenarioSelect.value = activeWorkspace.scenarioId;
  }
}

function syncLayoutForWorkspace() {
  const showMixBreakdown = isCombinedMixWorkspace(getActiveWorkspace());
  ui.tablePanel?.classList.toggle("is-hidden", showMixBreakdown);
  ui.metricsPanel?.classList.toggle("is-hidden", showMixBreakdown);
  ui.mixBreakdownPanel?.classList.toggle("is-hidden", !showMixBreakdown);
}

function renderActivePricingTables() {
  const workspace = getActiveWorkspace();
  if (isCombinedMixWorkspace(workspace)) {
    renderMixTables();
    return;
  }

  renderTable();
  if (ui.cMixTableBody) {
    ui.cMixTableBody.innerHTML = "";
  }
  if (ui.fMixTableBody) {
    ui.fMixTableBody.innerHTML = "";
  }
}

function renderTable() {
  const workspace = getActiveWorkspace();
  const originalRows = workspace.originalRows;
  const editableRows = workspace.editableRows;

  ui.tableBody.innerHTML = "";

  if (!originalRows.length) {
    addEmptyTableRow(ui.tableBody, "No rows available for this scenario.");
    return;
  }

  originalRows.forEach((originalRow, rowIndex) => {
    const editableRow = editableRows[rowIndex];
    const displayMaterial = stripMixPrefix(originalRow.material);
    const rowElement = document.createElement("tr");
    rowElement.innerHTML = buildPricingRowMarkup(originalRow, editableRow, rowIndex, displayMaterial, "");
    ui.tableBody.appendChild(rowElement);
    applyRowHighlight(rowIndex);
  });
}

function renderMixTables() {
  const workspace = getActiveWorkspace();
  const originalRows = workspace.originalRows;
  const editableRows = workspace.editableRows;

  ui.cMixTableBody.innerHTML = "";
  ui.fMixTableBody.innerHTML = "";

  originalRows.forEach((originalRow, rowIndex) => {
    const mixLabel = extractMixLabel(originalRow.material);
    const targetBody = mixLabel === "C MIX" ? ui.cMixTableBody : mixLabel === "F MIX" ? ui.fMixTableBody : null;
    if (!targetBody) {
      return;
    }

    const editableRow = editableRows[rowIndex];
    const displayMaterial = stripMixPrefix(originalRow.material);
    const rowElement = document.createElement("tr");
    rowElement.innerHTML = buildPricingRowMarkup(originalRow, editableRow, rowIndex, displayMaterial, mixLabel);
    targetBody.appendChild(rowElement);
    applyRowHighlight(rowIndex);
  });

  if (!ui.cMixTableBody.children.length) {
    addEmptyTableRow(ui.cMixTableBody, "No C MIX rows available.");
  }

  if (!ui.fMixTableBody.children.length) {
    addEmptyTableRow(ui.fMixTableBody, "No F MIX rows available.");
  }
}

function buildPricingRowMarkup(originalRow, editableRow, rowIndex, displayMaterial, mixLabel) {
  const materialLabel = mixLabel ? `${displayMaterial} (${mixLabel})` : displayMaterial;
  return `
      <td>${escapeHtml(displayMaterial)}</td>
      <td>${formatNumber(originalRow.qty, 3)}</td>
      <td>${formatNumber(originalRow.rate, 3)}</td>
      <td>${formatCurrency(originalRow.amount)}</td>
      <td>
        <input
          type="number"
          step="0.001"
          min="0"
          data-row-index="${rowIndex}"
          data-field="qty"
          value="${toInputValue(editableRow.qty)}"
          aria-label="Editable qty for ${escapeHtml(materialLabel)}"
        />
      </td>
      <td>
        <input
          type="number"
          step="0.001"
          min="0"
          data-row-index="${rowIndex}"
          data-field="rate"
          value="${toInputValue(editableRow.rate)}"
          aria-label="Editable rate for ${escapeHtml(materialLabel)}"
        />
      </td>
      <td class="amount-cell" data-edit-amount-index="${rowIndex}">${formatCurrency(editableRow.amount)}</td>
      <td class="difference-cell" data-diff-index="${rowIndex}">${formatDifference(editableRow.amount - originalRow.amount)}</td>
    `;
}

function addEmptyTableRow(tableBody, message) {
  const emptyRow = document.createElement("tr");
  emptyRow.innerHTML = `<td colspan="8">${escapeHtml(message)}</td>`;
  tableBody.appendChild(emptyRow);
}

function updateRowDom(rowIndex) {
  const workspace = getActiveWorkspace();
  const originalRow = workspace.originalRows[rowIndex];
  const editableRow = workspace.editableRows[rowIndex];
  const tableBody = resolveTableBodyForRowIndex(workspace, rowIndex);

  if (!originalRow || !editableRow || !tableBody) {
    return;
  }

  const amountCell = tableBody.querySelector(`[data-edit-amount-index="${rowIndex}"]`);
  const differenceCell = tableBody.querySelector(`[data-diff-index="${rowIndex}"]`);

  if (amountCell) {
    amountCell.textContent = formatCurrency(editableRow.amount);
  }

  if (differenceCell) {
    const diff = editableRow.amount - originalRow.amount;
    differenceCell.textContent = formatDifference(diff);
    differenceCell.classList.remove("increased", "decreased", "neutral");
  }

  applyRowHighlight(rowIndex);
}

function applyRowHighlight(rowIndex) {
  const workspace = getActiveWorkspace();
  const originalRow = workspace.originalRows[rowIndex];
  const editableRow = workspace.editableRows[rowIndex];
  const tableBody = resolveTableBodyForRowIndex(workspace, rowIndex);

  if (!originalRow || !editableRow || !tableBody) {
    return;
  }

  const qtyInput = tableBody.querySelector(`input[data-row-index="${rowIndex}"][data-field="qty"]`);
  const rateInput = tableBody.querySelector(`input[data-row-index="${rowIndex}"][data-field="rate"]`);
  if (qtyInput) {
    qtyInput.classList.toggle("modified-input", !isSameNumber(editableRow.qty, originalRow.qty));
  }

  if (rateInput) {
    rateInput.classList.toggle("modified-input", !isSameNumber(editableRow.rate, originalRow.rate));
  }
}

function resolveTableBodyForRowIndex(workspace, rowIndex) {
  const originalRow = workspace.originalRows[rowIndex];
  if (!originalRow) {
    return null;
  }

  if (isCombinedMixWorkspace(workspace)) {
    const mixLabel = extractMixLabel(originalRow.material);
    if (mixLabel === "C MIX") {
      return ui.cMixTableBody;
    }
    if (mixLabel === "F MIX") {
      return ui.fMixTableBody;
    }
  }

  return ui.tableBody;
}

function updateSummary() {
  const workspace = getActiveWorkspace();
  const totalOriginal = sumBy(workspace.originalRows, "amount");
  const totalModified = sumBy(workspace.editableRows, "amount");
  const totalDiff = totalModified - totalOriginal;
  const originalBatchQty = sumBy(workspace.originalRows, "qty");
  const modifiedBatchQty = sumBy(workspace.editableRows, "qty");
  const batchQtyDiff = modifiedBatchQty - originalBatchQty;

  if (ui.totalOriginal) {
    ui.totalOriginal.textContent = formatCurrency(totalOriginal);
  }
  if (ui.totalModified) {
    ui.totalModified.textContent = formatCurrency(totalModified);
  }
  if (ui.totalDifference) {
    ui.totalDifference.textContent = formatDifference(totalDiff);
  }
  if (ui.totalBatchQuantity) {
    ui.totalBatchQuantity.textContent = `${formatNumber(originalBatchQty, 3)} -> ${formatNumber(modifiedBatchQty, 3)}`;
  }
  if (ui.totalBatchQtyDifference) {
    ui.totalBatchQtyDifference.textContent = formatSignedNumber(batchQtyDiff, 3);
  }

  if (ui.totalDiffCard) {
    applyTrendClass(ui.totalDiffCard, totalDiff);
  }
}

function updatePieceMetrics() {
  const workspace = getActiveWorkspace();
  const metrics = computePieceMetrics(workspace);
  const showMixBreakdown = isCombinedMixWorkspace(workspace);

  ui.weightOriginal.textContent = formatNumber(metrics.originalWeightPerPiece, 3);
  if (!showMixBreakdown) {
    ui.weightInput.value = toInputValue(metrics.modifiedWeightPerPiece);
  }

  if (ui.batchQtyOriginal) {
    ui.batchQtyOriginal.textContent = formatNumber(metrics.originalBatchQty, 3);
  }
  if (ui.batchQtyModified) {
    ui.batchQtyModified.textContent = formatNumber(metrics.modifiedBatchQty, 3);
  }
  if (ui.batchQtyDifference) {
    ui.batchQtyDifference.textContent = formatSignedNumber(metrics.batchQtyDiff, 3);
  }

  ui.piecesOriginal.textContent = formatNumber(metrics.originalPieces, 3);
  ui.piecesModified.textContent = formatNumber(metrics.modifiedPieces, 3);
  ui.piecesDifference.textContent = formatSignedNumber(metrics.piecesDiff, 3);

  ui.rmOriginal.textContent = formatCurrency(metrics.originalRmCostPerPiece);
  ui.rmModified.textContent = formatCurrency(metrics.modifiedRmCostPerPiece);
  ui.rmDifference.textContent = formatDifference(metrics.rmCostPerPieceDiff);
}

function computePieceMetrics(workspace) {
  if (isCombinedMixWorkspace(workspace)) {
    const cMix = computeMixMetrics(workspace, "C");
    const fMix = computeMixMetrics(workspace, "F");

    const totalOriginal = cMix.totalOriginal + fMix.totalOriginal;
    const totalModified = cMix.totalModified + fMix.totalModified;
    const originalBatchQty = cMix.originalBatchQty + fMix.originalBatchQty;
    const modifiedBatchQty = cMix.modifiedBatchQty + fMix.modifiedBatchQty;
    const originalPieces = cMix.originalPieces + fMix.originalPieces;
    const modifiedPieces = cMix.modifiedPieces + fMix.modifiedPieces;

    const originalWeightPerPiece = originalPieces > 0 ? originalBatchQty / originalPieces : workspace.originalWeightPerPiece;
    const modifiedWeightPerPiece = modifiedPieces > 0 ? modifiedBatchQty / modifiedPieces : workspace.editableWeightPerPiece;
    const originalRmCostPerPiece = originalPieces > 0 ? totalOriginal / originalPieces : 0;
    const modifiedRmCostPerPiece = modifiedPieces > 0 ? totalModified / modifiedPieces : 0;

    return {
      originalBatchQty,
      modifiedBatchQty,
      batchQtyDiff: modifiedBatchQty - originalBatchQty,
      originalWeightPerPiece,
      modifiedWeightPerPiece,
      originalPieces,
      modifiedPieces,
      piecesDiff: modifiedPieces - originalPieces,
      originalRmCostPerPiece,
      modifiedRmCostPerPiece,
      rmCostPerPieceDiff: modifiedRmCostPerPiece - originalRmCostPerPiece
    };
  }

  const totalOriginal = sumBy(workspace.originalRows, "amount");
  const totalModified = sumBy(workspace.editableRows, "amount");
  const originalBatchQty = sumBy(workspace.originalRows, "qty");
  const modifiedBatchQty = sumBy(workspace.editableRows, "qty");

  const originalWeightPerPiece = workspace.originalWeightPerPiece > 0 ? workspace.originalWeightPerPiece : 1;
  const modifiedWeightPerPiece = workspace.editableWeightPerPiece > 0 ? workspace.editableWeightPerPiece : originalWeightPerPiece;

  const originalPieces = originalWeightPerPiece > 0 ? originalBatchQty / originalWeightPerPiece : 0;
  const modifiedPieces = modifiedWeightPerPiece > 0 ? modifiedBatchQty / modifiedWeightPerPiece : 0;
  const originalRmCostPerPiece = originalPieces > 0 ? totalOriginal / originalPieces : 0;
  const modifiedRmCostPerPiece = modifiedPieces > 0 ? totalModified / modifiedPieces : 0;

  return {
    originalBatchQty,
    modifiedBatchQty,
    batchQtyDiff: modifiedBatchQty - originalBatchQty,
    originalWeightPerPiece,
    modifiedWeightPerPiece,
    originalPieces,
    modifiedPieces,
    piecesDiff: modifiedPieces - originalPieces,
    originalRmCostPerPiece,
    modifiedRmCostPerPiece,
    rmCostPerPieceDiff: modifiedRmCostPerPiece - originalRmCostPerPiece
  };
}

function updateMixBreakdown() {
  const workspace = getActiveWorkspace();
  if (!isCombinedMixWorkspace(workspace)) {
    return;
  }

  const cMix = computeMixMetrics(workspace, "C");
  const fMix = computeMixMetrics(workspace, "F");

  ui.cMixTotalOriginal.textContent = formatCurrency(cMix.totalOriginal);
  ui.cMixTotalModified.textContent = formatCurrency(cMix.totalModified);
  ui.cMixTotalDifference.textContent = formatDifference(cMix.totalDiff);
  ui.cMixBatchQty.textContent = `${formatNumber(cMix.originalBatchQty, 3)} -> ${formatNumber(cMix.modifiedBatchQty, 3)}`;
  ui.cMixWeightInput.value = toInputValue(cMix.modifiedWeightPerPiece);
  ui.cMixPiecesOriginal.textContent = formatNumber(cMix.originalPieces, 3);
  ui.cMixPiecesModified.textContent = formatNumber(cMix.modifiedPieces, 3);
  ui.cMixCppOriginal.textContent = formatCurrency(cMix.originalRmCostPerPiece);
  ui.cMixCppModified.textContent = formatCurrency(cMix.modifiedRmCostPerPiece);

  ui.fMixTotalOriginal.textContent = formatCurrency(fMix.totalOriginal);
  ui.fMixTotalModified.textContent = formatCurrency(fMix.totalModified);
  ui.fMixTotalDifference.textContent = formatDifference(fMix.totalDiff);
  ui.fMixBatchQty.textContent = `${formatNumber(fMix.originalBatchQty, 3)} -> ${formatNumber(fMix.modifiedBatchQty, 3)}`;
  ui.fMixWeightInput.value = toInputValue(fMix.modifiedWeightPerPiece);
  ui.fMixPiecesOriginal.textContent = formatNumber(fMix.originalPieces, 3);
  ui.fMixPiecesModified.textContent = formatNumber(fMix.modifiedPieces, 3);
  ui.fMixCppOriginal.textContent = formatCurrency(fMix.originalRmCostPerPiece);
  ui.fMixCppModified.textContent = formatCurrency(fMix.modifiedRmCostPerPiece);

  // Google Sheet logic: C+F mix cost/piece is the sum of each mix cost/piece.
  const originalCostPerPiece = cMix.originalRmCostPerPiece + fMix.originalRmCostPerPiece;
  const modifiedCostPerPiece = cMix.modifiedRmCostPerPiece + fMix.modifiedRmCostPerPiece;

  ui.cfMixCostPerPieceOriginal.textContent = formatCurrency(originalCostPerPiece);
  ui.cfMixCostPerPieceModified.textContent = formatCurrency(modifiedCostPerPiece);
  ui.cfMixCostPerPieceDifference.textContent = formatDifference(modifiedCostPerPiece - originalCostPerPiece);
}

function computeMixMetrics(workspace, mixKey) {
  const originalRows = getMixRows(workspace.originalRows, mixKey);
  const editableRows = getMixRows(workspace.editableRows, mixKey);

  const totalOriginal = sumBy(originalRows, "amount");
  const totalModified = sumBy(editableRows, "amount");
  const originalBatchQty = sumBy(originalRows, "qty");
  const modifiedBatchQty = sumBy(editableRows, "qty");

  const originalWeightPerPiece = getMixWeightPerPiece(workspace, mixKey, "original");
  const modifiedWeightPerPiece = getMixWeightPerPiece(workspace, mixKey, "editable");
  const originalPieces = originalWeightPerPiece > 0 ? originalBatchQty / originalWeightPerPiece : 0;
  const modifiedPieces = modifiedWeightPerPiece > 0 ? modifiedBatchQty / modifiedWeightPerPiece : 0;
  const originalRmCostPerPiece = originalPieces > 0 ? totalOriginal / originalPieces : 0;
  const modifiedRmCostPerPiece = modifiedPieces > 0 ? totalModified / modifiedPieces : 0;

  return {
    totalOriginal,
    totalModified,
    totalDiff: totalModified - totalOriginal,
    originalBatchQty,
    modifiedBatchQty,
    originalWeightPerPiece,
    modifiedWeightPerPiece,
    originalPieces,
    modifiedPieces,
    piecesDiff: modifiedPieces - originalPieces,
    originalRmCostPerPiece,
    modifiedRmCostPerPiece,
    rmCostPerPieceDiff: modifiedRmCostPerPiece - originalRmCostPerPiece
  };
}

function updateWorkspaceOverview() {
  const a = state.workspaces.A;
  const b = state.workspaces.B;
  const c = state.workspaces.C;

  updateWorkspaceCard("A", a, ui.workspaceAName, ui.workspaceADiff);
  updateWorkspaceCard("B", b, ui.workspaceBName, ui.workspaceBDiff);
  updateWorkspaceCard("C", c, ui.workspaceCName, ui.workspaceCDiff);
}

function updateWorkspaceCard(workspaceKey, workspace, nameElement, diffElement) {
  if (!workspace.scenarioId) {
    nameElement.textContent = "Not selected";
    diffElement.textContent = "-";
    return;
  }

  const totalOriginal = sumBy(workspace.originalRows, "amount");
  const totalModified = sumBy(workspace.editableRows, "amount");
  const diff = totalModified - totalOriginal;

  nameElement.textContent = workspace.scenarioName;
  diffElement.textContent = `${workspaceKey}: ${formatDifference(diff)}`;
  applyTrendClass(diffElement, diff);
}

function normalizeDataset(rawData) {
  const currency = stringOrEmpty(rawData?.currency) || "INR";
  const scenarios = [];
  const rawScenarios = Array.isArray(rawData?.scenarios) ? rawData.scenarios : [];

  rawScenarios.forEach((rawScenario, index) => {
    const rows = [];
    const rawRows = Array.isArray(rawScenario?.rows) ? rawScenario.rows : [];

    rawRows.forEach((rawRow) => {
      const material = stringOrEmpty(rawRow?.material).trim();
      const qty = toMaybeNumber(rawRow?.qty);
      const rate = toMaybeNumber(rawRow?.rate);
      const amount = toMaybeNumber(rawRow?.amount);

      if (!material || qty == null || rate == null) {
        return;
      }

      rows.push({
        material,
        qty: roundValue(qty, 6),
        rate: roundValue(rate, 6),
        amount: roundValue(amount == null ? qty * rate : amount, 6)
      });
    });

    if (!rows.length) {
      return;
    }

    const scenarioName = stringOrEmpty(rawScenario?.name).trim() || `Scenario ${index + 1}`;
    const sheetName = stringOrEmpty(rawScenario?.sheet).trim();
    const baseProductName = deriveBaseProductName(scenarioName, sheetName);
    const mixTag = detectMixTag(rawScenario?.id, scenarioName);
    const scenario = {
      id: slugify(rawScenario?.id || scenarioName || `scenario-${index + 1}`),
      name: scenarioName,
      sheet: sheetName || baseProductName,
      baseProductName,
      mixTag,
      rows
    };

    const weightPerPiece = toMaybeNumber(rawScenario?.weightPerPiece);
    const numberOfPieces = toMaybeNumber(rawScenario?.numberOfPieces);
    const rmCostPerPiece = toMaybeNumber(rawScenario?.rmCostPerPiece);

    if (weightPerPiece != null && weightPerPiece > 0) {
      scenario.weightPerPiece = roundValue(weightPerPiece, 6);
    }
    if (numberOfPieces != null && numberOfPieces > 0) {
      scenario.numberOfPieces = roundValue(numberOfPieces, 6);
    }
    if (rmCostPerPiece != null && rmCostPerPiece > 0) {
      scenario.rmCostPerPiece = roundValue(rmCostPerPiece, 6);
    }

    scenarios.push(scenario);
  });

  const mergedScenarios = combineUniPaverMixes(scenarios).map(stripScenarioMergeMeta);
  dedupeScenarioIds(mergedScenarios);

  return {
    currency,
    scenarios: mergedScenarios
  };
}

function combineUniPaverMixes(scenarios) {
  const groupedMixes = new Map();
  const combinedIds = new Set();
  const mergedScenarios = [];

  scenarios.forEach((scenario) => {
    if (!isUniPaverScenario(scenario)) {
      return;
    }

    if (scenario.mixTag !== "C MIX" && scenario.mixTag !== "F MIX") {
      return;
    }

    const groupKey = getMixGroupKey(scenario);
    if (!groupKey) {
      return;
    }

    if (!groupedMixes.has(groupKey)) {
      groupedMixes.set(groupKey, { cMix: null, fMix: null });
    }

    const pair = groupedMixes.get(groupKey);
    if (scenario.mixTag === "C MIX") {
      pair.cMix = scenario;
    } else {
      pair.fMix = scenario;
    }
  });

  scenarios.forEach((scenario) => {
    if (combinedIds.has(scenario.id)) {
      return;
    }

    const groupKey = getMixGroupKey(scenario);
    const pair = groupKey ? groupedMixes.get(groupKey) : null;
    const shouldCombine = Boolean(pair && pair.cMix && pair.fMix && (scenario.id === pair.cMix.id || scenario.id === pair.fMix.id));

    if (!shouldCombine) {
      mergedScenarios.push(scenario);
      return;
    }

    mergedScenarios.push(createCombinedMixScenario(pair.cMix, pair.fMix));
    combinedIds.add(pair.cMix.id);
    combinedIds.add(pair.fMix.id);
  });

  return mergedScenarios;
}

function createCombinedMixScenario(cMixScenario, fMixScenario) {
  const baseProductName =
    stringOrEmpty(cMixScenario.baseProductName).trim() ||
    stringOrEmpty(fMixScenario.baseProductName).trim() ||
    stringOrEmpty(cMixScenario.sheet).trim() ||
    stringOrEmpty(fMixScenario.sheet).trim() ||
    stringOrEmpty(cMixScenario.name).trim();

  const combinedRows = [
    ...cMixScenario.rows.map((row) => ({
      material: `C MIX - ${row.material}`,
      qty: row.qty,
      rate: row.rate,
      amount: row.amount
    })),
    ...fMixScenario.rows.map((row) => ({
      material: `F MIX - ${row.material}`,
      qty: row.qty,
      rate: row.rate,
      amount: row.amount
    }))
  ];

  const combinedScenario = {
    id: `${normalizeMixScenarioId(cMixScenario.id)}-c-f-mix`,
    name: `${baseProductName} (C MIX + F MIX)`,
    sheet: stringOrEmpty(cMixScenario.sheet).trim() || stringOrEmpty(fMixScenario.sheet).trim() || baseProductName,
    baseProductName,
    mixMeta: {
      C: extractMixMetaFromScenario(cMixScenario),
      F: extractMixMetaFromScenario(fMixScenario)
    },
    rows: combinedRows
  };

  const totalPieces = safeNumber(cMixScenario.numberOfPieces) + safeNumber(fMixScenario.numberOfPieces);
  const totalBatchQty = sumBy(combinedRows, "qty");
  const totalAmount = sumBy(combinedRows, "amount");

  if (totalPieces > 0) {
    combinedScenario.numberOfPieces = roundValue(totalPieces, 6);
    if (totalBatchQty > 0) {
      combinedScenario.weightPerPiece = roundValue(totalBatchQty / totalPieces, 6);
    }
    if (totalAmount > 0) {
      combinedScenario.rmCostPerPiece = roundValue(totalAmount / totalPieces, 6);
    }
  } else {
    const fallbackWeight = toMaybeNumber(cMixScenario.weightPerPiece) ?? toMaybeNumber(fMixScenario.weightPerPiece);
    if (fallbackWeight != null && fallbackWeight > 0) {
      combinedScenario.weightPerPiece = roundValue(fallbackWeight, 6);
    }
  }

  return combinedScenario;
}

function extractMixMetaFromScenario(scenario) {
  const mixMeta = {};

  const weightPerPiece = toMaybeNumber(scenario.weightPerPiece);
  if (weightPerPiece != null && weightPerPiece > 0) {
    mixMeta.weightPerPiece = roundValue(weightPerPiece, 6);
  }

  const numberOfPieces = toMaybeNumber(scenario.numberOfPieces);
  if (numberOfPieces != null && numberOfPieces > 0) {
    mixMeta.numberOfPieces = roundValue(numberOfPieces, 6);
  }

  const rmCostPerPiece = toMaybeNumber(scenario.rmCostPerPiece);
  if (rmCostPerPiece != null && rmCostPerPiece > 0) {
    mixMeta.rmCostPerPiece = roundValue(rmCostPerPiece, 6);
  }

  return mixMeta;
}

function normalizeMixScenarioId(id) {
  return stringOrEmpty(id).replace(/-(c|f)-mix$/i, "").replace(/-+$/g, "") || "uni-paver";
}

function getMixGroupKey(scenario) {
  return stringOrEmpty(scenario.baseProductName || scenario.sheet || scenario.name).trim().toLowerCase();
}

function isUniPaverScenario(scenario) {
  const text = `${stringOrEmpty(scenario.baseProductName)} ${stringOrEmpty(scenario.sheet)} ${stringOrEmpty(scenario.name)}`.toLowerCase();
  return text.includes("uni paver") || text.includes("uni pavr");
}

function detectMixTag(scenarioId, scenarioName) {
  const text = `${stringOrEmpty(scenarioId)} ${stringOrEmpty(scenarioName)}`.toLowerCase();

  if (/(^|[^a-z])c[\s-]*mix([^a-z]|$)|-c-mix\b/i.test(text)) {
    return "C MIX";
  }

  if (/(^|[^a-z])f[\s-]*mix([^a-z]|$)|-f-mix\b/i.test(text)) {
    return "F MIX";
  }

  return "";
}

function deriveBaseProductName(scenarioName, sheetName) {
  const sheet = stringOrEmpty(sheetName).trim();
  if (sheet) {
    return sheet.replace(/\s*-\s*[cf]\s*mix\s*$/i, "").trim();
  }

  const primaryName = stringOrEmpty(scenarioName).split("|")[0].trim();
  return primaryName.replace(/\s*-\s*[cf]\s*mix\s*$/i, "").trim();
}

function stripScenarioMergeMeta(scenario) {
  const { mixTag, baseProductName, ...cleanScenario } = scenario;
  return cleanScenario;
}

function dedupeScenarioIds(scenarios) {
  const seen = new Map();

  scenarios.forEach((scenario) => {
    const baseId = scenario.id || "scenario";
    const count = seen.get(baseId) || 0;

    if (count === 0) {
      scenario.id = baseId;
      seen.set(baseId, 1);
      return;
    }

    const nextCount = count + 1;
    scenario.id = `${baseId}-${nextCount}`;
    seen.set(baseId, nextCount);
  });
}

function resolvePersistedScenarioId(savedScenarioId) {
  const directId = stringOrEmpty(savedScenarioId).trim();
  if (!directId) {
    return "";
  }

  if (getScenarioById(directId)) {
    return directId;
  }

  const combinedId = normalizeMixScenarioId(directId) + "-c-f-mix";
  if (getScenarioById(combinedId)) {
    return combinedId;
  }

  return "";
}

function sumBy(rows, field) {
  return rows.reduce((total, row) => total + safeNumber(row[field]), 0);
}

function resolveInitialWeightPerPiece(scenario, originalRows) {
  const directWeight = toMaybeNumber(scenario.weightPerPiece);
  if (directWeight != null && directWeight > 0) {
    return directWeight;
  }

  const pieceCount = toMaybeNumber(scenario.numberOfPieces);
  const batchQty = sumBy(originalRows, "qty");
  if (pieceCount != null && pieceCount > 0 && batchQty > 0) {
    return batchQty / pieceCount;
  }

  return 1;
}

function resolveInitialMixWeights(scenario, originalRows) {
  const hasC = originalRows.some((row) => extractMixLabel(row.material) === "C MIX");
  const hasF = originalRows.some((row) => extractMixLabel(row.material) === "F MIX");
  if (!hasC || !hasF) {
    return {};
  }

  const mixMeta = scenario.mixMeta && typeof scenario.mixMeta === "object" ? scenario.mixMeta : {};
  return {
    C: resolveInitialMixWeight("C", mixMeta.C, originalRows),
    F: resolveInitialMixWeight("F", mixMeta.F, originalRows)
  };
}

function resolveInitialMixWeight(mixKey, mixMeta, originalRows) {
  const directWeight = toMaybeNumber(mixMeta?.weightPerPiece);
  if (directWeight != null && directWeight > 0) {
    return roundValue(directWeight, 6);
  }

  const pieceCount = toMaybeNumber(mixMeta?.numberOfPieces);
  const batchQty = sumBy(getMixRows(originalRows, mixKey), "qty");
  if (pieceCount != null && pieceCount > 0 && batchQty > 0) {
    return roundValue(batchQty / pieceCount, 6);
  }

  return 1;
}

function isCombinedMixWorkspace(workspace) {
  if (!workspace || !Array.isArray(workspace.originalRows) || !workspace.originalRows.length) {
    return false;
  }

  const labels = new Set(
    workspace.originalRows
      .map((row) => extractMixLabel(row.material))
      .filter((label) => Boolean(label))
  );

  return labels.has("C MIX") && labels.has("F MIX");
}

function getMixRows(rows, mixKey) {
  const targetLabel = mixKey === "C" ? "C MIX" : mixKey === "F" ? "F MIX" : "";
  if (!targetLabel) {
    return [];
  }
  return rows.filter((row) => extractMixLabel(row.material) === targetLabel);
}

function getMixWeightPerPiece(workspace, mixKey, mode) {
  const source = mode === "editable" ? workspace.editableMixWeights : workspace.originalMixWeights;
  const value = toMaybeNumber(source?.[mixKey]);
  if (value != null && value > 0) {
    return value;
  }
  return 1;
}

function extractMixLabel(material) {
  const text = stringOrEmpty(material).trim();
  if (/^C\s*MIX\s*-\s*/i.test(text)) {
    return "C MIX";
  }
  if (/^F\s*MIX\s*-\s*/i.test(text)) {
    return "F MIX";
  }
  return "";
}

function stripMixPrefix(material) {
  return stringOrEmpty(material).replace(/^[CF]\s*MIX\s*-\s*/i, "").trim();
}

function applyTrendClass(element, diff) {
  element.classList.remove("increased", "decreased", "neutral");
  if (isSameNumber(diff, 0)) {
    element.classList.add("neutral");
    return;
  }

  if (diff > 0) {
    element.classList.add("increased");
  } else {
    element.classList.add("decreased");
  }
}

function formatCurrency(value) {
  const number = safeNumber(value);
  const currency = state.dataset?.currency || "INR";
  const symbol = `${currency} `;
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(number);
  return `${symbol}${formatted}`;
}

function formatDifference(value) {
  const number = safeNumber(value);
  if (isSameNumber(number, 0)) {
    return `${formatCurrency(0)}`;
  }

  const sign = number > 0 ? "+" : "-";
  return `${sign}${formatCurrency(Math.abs(number))}`;
}

function formatSignedNumber(value, maxFractionDigits) {
  const number = safeNumber(value);
  if (isSameNumber(number, 0)) {
    return formatNumber(0, maxFractionDigits);
  }

  const sign = number > 0 ? "+" : "-";
  return `${sign}${formatNumber(Math.abs(number), maxFractionDigits)}`;
}

function formatNumber(value, maxFractionDigits) {
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits
  }).format(safeNumber(value));
}

function toInputValue(value) {
  return String(roundValue(safeNumber(value), 6));
}

function toExcelSheetName(name, workspaceKey) {
  const raw = `${name} (${workspaceKey})`;
  const sanitized = stringOrEmpty(raw).replace(/[\\\/\?\*\[\]\:]/g, " ").trim();
  return (sanitized || "Edited Scenario").slice(0, 31);
}

function timestampForFile() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const min = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  return `${yyyy}${mm}${dd}-${hh}${min}${ss}`;
}

async function parseJsonSafely(response) {
  try {
    return await response.json();
  } catch (error) {
    return null;
  }
}

function setStatus(message) {
  ui.statusMessage.textContent = message;
}

function safeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function toMaybeNumber(value) {
  if (value == null || value === "") {
    return null;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function roundValue(value, precision) {
  const factor = 10 ** precision;
  return Math.round(safeNumber(value) * factor) / factor;
}

function isSameNumber(a, b) {
  return Math.abs(safeNumber(a) - safeNumber(b)) < 0.000001;
}

function slugify(value) {
  return stringOrEmpty(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "scenario";
}

function stringOrEmpty(value) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function deepFreeze(object) {
  if (!object || typeof object !== "object" || Object.isFrozen(object)) {
    return object;
  }

  Object.freeze(object);

  Object.getOwnPropertyNames(object).forEach((property) => {
    deepFreeze(object[property]);
  });

  return object;
}

function escapeHtml(value) {
  return stringOrEmpty(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
