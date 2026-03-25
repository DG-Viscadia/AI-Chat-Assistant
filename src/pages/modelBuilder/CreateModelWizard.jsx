// src/pages/modelBuilder/CreateModelWizard.jsx
// Using Report Automation structure and styling with step-by-step wizard
import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { LuArrowLeft, LuArrowRight, LuDownload, LuChartNoAxesCombined, LuFolderTree } from "react-icons/lu";
import { PiFlask } from "react-icons/pi";
import { v4 as uuidv4 } from 'uuid';
import LoggedInParent from "../../components/LoggedInParent";
import CreatableInput from "../../components/CreatableInput";
import CreateAssetModal from "../../components/CreateAssetModal";
import CreateFieldModal from "../../components/CreateFieldModal";
import { DEFAULT_REGION, MODEL_PHASES } from "../../config/regionConfig";
import { fetchAssets, createAsset, fetchModels, createNewModel, downloadPresignedFile } from "../../api/apiService";
import { getAccessToken, getUserAttributes } from "../../api/auth";
import { fetchAndCacheUserAccess } from "../../services/homeCacheService";
import { getUserIdFromCache } from "../../utils/userUtils";
import "../../styles/ReportAutomation.css";
import "../../styles/CreateModelWizard.css";

// ============================================================================
// DATA & CONSTANTS
// ============================================================================
const MODEL_TEMPLATES = [
  {
    id: "gtm",
    label: "GTM Model",
    description: "In-market brands to quantify patient flow and forecast performance",
    icon: "LuChartNoAxesCombined",
    phase: "INLINE",
    disabled: false
  },
  {
    id: "pipeline",
    label: "Pipeline Model",
    description: "Pre-launch assets to size opportunities and assess impacts",
    icon: "PiFlask",
    phase: "PIPELINE",
    disabled: false
  }
];

// ============================================================================
// HELPER FUNCTIONS - API PAYLOAD BUILDERS
// ============================================================================

/**
 * Builds excel_cell_mappings array for the API request
 */
function buildExcelCellMappings(formData, modelUuid, templateId) {
  const mappings = [];

  // Sheet: cloud_backend_md (common for all templates)
  mappings.push(
    { sheet: "cloud_backend_md", cell: "B1", value: formData.region || "" },
    { sheet: "cloud_backend_md", cell: "B2", value: formData.tumorName || "" },
    { sheet: "cloud_backend_md", cell: "B3", value: formData.indicationName || "" },
    { sheet: "cloud_backend_md", cell: "B4", value: formData.asset || "" },
    { sheet: "cloud_backend_md", cell: "B5", value: `${formData.asset || ""} | ${formData.indicationName || ""}` },
    { sheet: "cloud_backend_md", cell: "B6", value: formData.modelName || "" },
    { sheet: "cloud_backend_md", cell: "B7", value: modelUuid },
    { sheet: "cloud_backend_md", cell: "B8", value: "FORECAST" },
    { sheet: "cloud_backend_md", cell: "B9", value: formData.assetPhase || "" }
  );

  // Sheet: Control (GTM template specific)
  if (templateId === 'gtm') {
    // Basic info
    mappings.push(
      { sheet: "Control", cell: "D5", value: formData.startYear?.toString() || "" },
      { sheet: "Control", cell: "D8", value: formData.asset || "" },
      { sheet: "Control", cell: "D11", value: formData.indicationName || "" }
    );

    // Epidemiology Biomarkers
    mappings.push(
      { sheet: "Control", cell: "D14", value: formData.numEpiFactors?.toString() || "0" }
    );

    // Biomarker names (D17-D20, up to 4)
    const biomarkerCells = ['D17', 'D18', 'D19', 'D20'];
    for (let i = 0; i < 4; i++) {
      if (formData.epiBiomarkerNames && formData.epiBiomarkerNames[i]) {
        mappings.push({
          sheet: "Control",
          cell: biomarkerCells[i],
          value: formData.epiBiomarkerNames[i]
        });
      }
    }

    // Line of Therapy count
    mappings.push(
      { sheet: "Control", cell: "D29", value: formData.numLineTherapies?.toString() || "0" }
    );

    // Epidemiological Discount Factors
    mappings.push(
      { sheet: "Control", cell: "D40", value: formData.numEpiFactors?.toString() || "0" }
    );

    // Discount factor names (D43-D52, up to 10)
    const discountCells = ['D43', 'D44', 'D45', 'D46', 'D47', 'D48', 'D49', 'D50', 'D51', 'D52'];
    for (let i = 0; i < 10; i++) {
      if (formData.discountFactorNames && formData.discountFactorNames[i]) {
        mappings.push({
          sheet: "Control",
          cell: discountCells[i],
          value: formData.discountFactorNames[i]
        });
      }
    }
  }
  // Sheet: Control (Pipeline template specific)
  else if (templateId === 'pipeline') {
    // Model Start Year
    mappings.push(
      { sheet: "Control", cell: "D4", value: formData.modelStartYear?.toString() || "" }
    );

    // Indication Name
    mappings.push(
      { sheet: "Control", cell: "D7", value: formData.indicationName || "" }
    );

    // Epidemiology Biomarkers (count + names)
    mappings.push(
      { sheet: "Control", cell: "D10", value: formData.numBiomarkers?.toString() || "0" }
    );
    const biomarkerCells = ['D12', 'D13', 'D14', 'D15'];
    for (let i = 0; i < 4; i++) {
      if (formData.epiBiomarkerNames && formData.epiBiomarkerNames[i]) {
        mappings.push({
          sheet: "Control",
          cell: biomarkerCells[i],
          value: formData.epiBiomarkerNames[i]
        });
      }
    }

    // Line of Therapy (count + names)
    mappings.push(
      { sheet: "Control", cell: "D25", value: formData.numLineOfTherapy?.toString() || "0" }
    );
    const lotCells = ['D27', 'D28', 'D29', 'D30', 'D31', 'D32'];
    for (let i = 0; i < 6; i++) {
      if (formData.lineOfTherapyNames && formData.lineOfTherapyNames[i]) {
        mappings.push({
          sheet: "Control",
          cell: lotCells[i],
          value: formData.lineOfTherapyNames[i]
        });
      }
    }

    // Epidemiological Discount Factors (count + names)
    mappings.push(
      { sheet: "Control", cell: "D35", value: formData.numDiscountFactors?.toString() || "0" }
    );
    const discountCellsPipeline = ['D37', 'D38', 'D39', 'D40', 'D41', 'D42', 'D43', 'D44', 'D45', 'D46'];
    for (let i = 0; i < 10; i++) {
      if (formData.discountFactorNames && formData.discountFactorNames[i]) {
        mappings.push({
          sheet: "Control",
          cell: discountCellsPipeline[i],
          value: formData.discountFactorNames[i]
        });
      }
    }

    // Segments (count + names)
    mappings.push(
      { sheet: "Control", cell: "D49", value: formData.numSegments?.toString() || "0" }
    );
    const segmentCells = ['D51', 'D52', 'D53', 'D54', 'D55', 'D56', 'D57', 'D58', 'D59', 'D60'];
    for (let i = 0; i < 10; i++) {
      if (formData.segmentNames && formData.segmentNames[i]) {
        mappings.push({
          sheet: "Control",
          cell: segmentCells[i],
          value: formData.segmentNames[i]
        });
      }
    }

    // Drug Classes (count + names)
    mappings.push(
      { sheet: "Control", cell: "D63", value: formData.numDrugClasses?.toString() || "0" }
    );
    const drugClassCells = ['D65', 'D66', 'D67', 'D68'];
    for (let i = 0; i < 4; i++) {
      if (formData.drugClassNames && formData.drugClassNames[i]) {
        mappings.push({
          sheet: "Control",
          cell: drugClassCells[i],
          value: formData.drugClassNames[i]
        });
      }
    }

    // Treatment Regimens (count + names + revenue tracking + drug class)
    mappings.push(
      { sheet: "Control", cell: "D71", value: formData.numTreatmentRegimens?.toString() || "0" }
    );
    const regimenStartRow = 74;
    for (let i = 0; i < 20; i++) {
      const rowNum = regimenStartRow + i;
      // Regimen name (D74-D93)
      if (formData.treatmentRegimenNames && formData.treatmentRegimenNames[i]) {
        mappings.push({
          sheet: "Control",
          cell: `D${rowNum}`,
          value: formData.treatmentRegimenNames[i]
        });
      }
      // Revenue tracking (E74-E93) - convert boolean to Yes/No
      if (formData.treatmentRegimenTracking && formData.treatmentRegimenTracking[i] !== undefined) {
        mappings.push({
          sheet: "Control",
          cell: `E${rowNum}`,
          value: formData.treatmentRegimenTracking[i] ? "Yes" : "No"
        });
      }
      // Drug class (F74-F93)
      if (formData.treatmentRegimenClass && formData.treatmentRegimenClass[i]) {
        mappings.push({
          sheet: "Control",
          cell: `F${rowNum}`,
          value: formData.treatmentRegimenClass[i]
        });
      }
    }
  }

  return mappings;
}

/**
 * Builds complete API payload for creating a new model
 */
function buildAPIPayload(formData, userId, templateId) {
  const modelUuid = uuidv4();

  // Determine template file name
  const templateFile = templateId === 'gtm'
    ? 'GTM Template 0.02NG.xlsm'
    : 'Pipeline Template 0.02NG.xlsm';

  return {
    operation: "CREATE",
    user_id: userId?.toString() || "",
    model_uuid: modelUuid,
    asset: formData.asset || "",
    indication: formData.tumorName || "",  // API indication = form tumorName
    sub_indication: formData.indicationName || "",  // API sub_indication = form indicationName
    region: formData.region || "",
    model_name: formData.modelName || "",
    model_phase: formData.assetPhase || "",
    model_type: "FORECAST",  // Fixed value
    template_file: templateFile,
    excel_cell_mappings: buildExcelCellMappings(formData, modelUuid, templateId)
  };
}

// ============================================================================
// COMPONENT
// ============================================================================
export default function CreateModelWizard() {
  const navigate = useNavigate();

  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [currentStep, setCurrentStep] = useState(0); // 0 = instructions, 1-3 = wizard steps
  const [errors, setErrors] = useState({});
  const [downloading, setDownloading] = useState(false);
  const [userId, setUserId] = useState(null);
  const [userIdLoading, setUserIdLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState(null);
  const [downloadUrl, setDownloadUrl] = useState(null);
  const [creatingModel, setCreatingModel] = useState(false);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [duplicateModelInfo, setDuplicateModelInfo] = useState(null);

  // API data states
  const [assets, setAssets] = useState([]);
  const [tumors, setTumors] = useState([]);
  const [indications, setIndications] = useState([]);
  const [models, setModels] = useState([]); // Store all models for duplicate checking
  const [tumorIndicationMap, setTumorIndicationMap] = useState(new Map()); // Maps tumor -> [sub_indications]
  const [filteredIndications, setFilteredIndications] = useState([]); // Filtered based on selected tumor
  const [loadingData, setLoadingData] = useState(false);
  const [showCreateAssetModal, setShowCreateAssetModal] = useState(false);
  const [creatingAsset, setCreatingAsset] = useState(false);
  const [showCreateTumorModal, setShowCreateTumorModal] = useState(false);
  const [showCreateIndicationModal, setShowCreateIndicationModal] = useState(false);

  const [formData, setFormData] = useState({
    region: DEFAULT_REGION.value,
    regionLabel: DEFAULT_REGION.label,
    asset: "",
    tumorName: "",
    indicationName: "",
    modelName: "",
    assetPhase: "",
    startYear: new Date().getFullYear(),
    numStages: null,
    numLineTherapies: null,
    numEpiFactors: null,
    numEvents: null,
    numFinancialAssumptions: null,
    // Pipeline specific fields
    numSegments: null,
    numDrugClasses: null,
    numTreatmentRegimens: null,
    includeBumpUp: false,
    includeBolus: false,
    includeLOE: false,
    includeInventoryExFactory: false,
    // GTM Step 3 - Names for each item
    epiBiomarkerNames: [],
    lineTherapyNames: [],
    discountFactorNames: [],
    // Pipeline Step 3 - Names for each item
    segmentNames: [],
    drugClassNames: [],
    treatmentRegimenNames: [],
    treatmentRegimenTracking: [],
    treatmentRegimenClass: []
  });

  // Auto-generate model name
  useEffect(() => {
    if (formData.asset && formData.tumorName && formData.indicationName) {
      const name = `${formData.asset.trim()}_${formData.tumorName.trim()}_${formData.indicationName.trim()}_Model`;
      setFormData(prev => ({ ...prev, modelName: name }));
    }
  }, [formData.asset, formData.tumorName, formData.indicationName]);

  // Filter indications based on selected tumor
  useEffect(() => {
    if (formData.tumorName && tumorIndicationMap.has(formData.tumorName)) {
      // Tumor selected from metadata - show its sub-indications
      const tumorIndications = tumorIndicationMap.get(formData.tumorName) || [];
      setFilteredIndications(tumorIndications);
      // Don't reset indication - allow custom values alongside filtered options
    } else {
      // No tumor selected or custom tumor - show all indications
      setFilteredIndications(indications);
    }
  }, [formData.tumorName, tumorIndicationMap, indications]);

  // Get user ID on mount
  useEffect(() => {
    async function loadUserId() {
      setUserIdLoading(true);
      try {
        const id = await getUserIdFromCache();
        if (id) {
          setUserId(id);
          console.log('[CreateModelWizard] User ID loaded successfully:', id);
        } else {
          console.error('[CreateModelWizard] Failed to get user ID');
          setErrorMessage('Failed to load user information. Please refresh the page.');
        }
      } catch (error) {
        console.error('[CreateModelWizard] Error loading user ID:', error);
        setErrorMessage('Failed to load user information. Please refresh the page.');
      } finally {
        setUserIdLoading(false);
      }
    }
    loadUserId();
  }, []);

  // ============================================================================
  // API DATA FETCHING
  // ============================================================================

  /**
   * Fetch assets and model library data in parallel when template is selected
   */
  const fetchWizardData = async () => {
    if (!userId) {
      setErrorMessage('User ID not found. Please refresh the page.');
      return;
    }

    setLoadingData(true);
    setErrorMessage(null);
    try {
      const token = await getAccessToken();

      console.log('[CreateModelWizard] Fetching wizard data with userId:', userId);

      // Fetch APIs separately to handle partial failures
      let assetsResponse = null;
      let modelsResponse = null;
      let assetsError = null;
      let modelsError = null;

      // Fetch Assets
      try {
        assetsResponse = await fetchAssets(token, userId);
        console.log('[CreateModelWizard] Assets API success');
      } catch (err) {
        assetsError = err;
        console.error('[CreateModelWizard] Assets API failed:', err);
      }

      // Fetch Models
      try {
        modelsResponse = await fetchModels(token, userId);
        console.log('[CreateModelWizard] Models API success');
      } catch (err) {
        modelsError = err;
        console.error('[CreateModelWizard] Models API failed:', err);
      }

      // Process assets - filter non-deprecated
      const assetList = assetsResponse?.assets || [];
      const assetNames = assetList
        .map(a => a.asset_name || a.asset)
        .filter(name => name && name !== '-');

      console.log('[CreateModelWizard] Assets response:', {
        success: !assetsError,
        raw: assetsResponse,
        assetList: assetList,
        assetNames: assetNames
      });

      setAssets(assetNames);

      // Process models - extract unique tumors and indications
      // fetchModels already returns the models array directly, not wrapped
      const modelsData = Array.isArray(modelsResponse) ? modelsResponse : [];

      // Store models for duplicate checking
      setModels(modelsData);

      console.log('[CreateModelWizard] Processing models:', {
        success: !modelsError,
        modelsLength: modelsData.length,
        sampleModel: modelsData[0]
      });

      // Extract unique tumor values (indication field) and build tumor-indication mapping
      const tumorSet = new Set();
      const indicationSet = new Set();
      const tumorToIndications = new Map(); // tumor -> Set of sub_indications

      const excludedValues = ['ALL', 'Total', 'ACTUALS', '-'];

      modelsData.forEach(model => {
        const tumor = model.indication;
        const subIndication = model.sub_indication;

        if (tumor && !excludedValues.includes(tumor)) {
          tumorSet.add(tumor);

          // Build mapping of tumor to its sub-indications
          if (subIndication && !excludedValues.includes(subIndication)) {
            if (!tumorToIndications.has(tumor)) {
              tumorToIndications.set(tumor, new Set());
            }
            tumorToIndications.get(tumor).add(subIndication);
          }
        }

        if (subIndication && !excludedValues.includes(subIndication)) {
          indicationSet.add(subIndication);
        }
      });

      // Convert Sets to sorted arrays in the map
      const finalMap = new Map();
      tumorToIndications.forEach((subIndicationsSet, tumor) => {
        finalMap.set(tumor, Array.from(subIndicationsSet).sort());
      });

      setTumors(Array.from(tumorSet).sort());
      setIndications(Array.from(indicationSet).sort());
      setTumorIndicationMap(finalMap);

      console.log('[CreateModelWizard] Data loaded:', {
        assets: assetNames.length,
        tumors: tumorSet.size,
        indications: indicationSet.size,
        tumorsList: Array.from(tumorSet).sort(),
        indicationsList: Array.from(indicationSet).sort(),
        tumorIndicationMapping: Object.fromEntries(finalMap)
      });

      // Show error message if any API failed
      if (assetsError || modelsError) {
        const failedAPIs = [];
        if (assetsError) failedAPIs.push('Assets');
        if (modelsError) failedAPIs.push('Model Library');

        setErrorMessage(
          `Failed to load ${failedAPIs.join(' and ')} data. ` +
          `${modelsError?.message === 'Service Unavailable' ? 'The Model Library service is temporarily unavailable. ' : ''}` +
          `Some dropdowns may be empty. Please try again.`
        );
      }

    } catch (err) {
      console.error('[CreateModelWizard] Failed to fetch wizard data:', err);
      setErrorMessage('Failed to load data. Please try again.');
    } finally {
      setLoadingData(false);
    }
  };

  /**
   * Handle creating new asset
   */
  const handleCreateAsset = async (assetName) => {
    if (!userId) {
      setErrorMessage('User ID not found. Please refresh the page.');
      return;
    }

    setCreatingAsset(true);
    setErrorMessage(null);
    try {
      const token = await getAccessToken();
      const response = await createAsset(token, userId, assetName, "No");

      if (response.ok) {
        // Refetch assets from API to get the latest list
        const assetsResponse = await fetchAssets(token, userId);
        if (assetsResponse.ok) {
          const assetList = assetsResponse.assets || [];
          const assetNames = assetList.map(a => a.asset_name || a.asset);
          setAssets(assetNames);

          console.log('[CreateModelWizard] Assets refetched after creation:', {
            assetList: assetList,
            assetNames: assetNames
          });
        }

        // Set as selected value
        setFormData(prev => ({ ...prev, asset: assetName }));
        // Close modal
        setShowCreateAssetModal(false);

        console.log('[CreateModelWizard] Asset created and list refreshed:', assetName);
      }
    } catch (err) {
      console.error('[CreateModelWizard] Failed to create asset:', err);
      throw err; // Let modal handle error display
    } finally {
      setCreatingAsset(false);
    }
  };

  const handleCreateTumor = (tumorName) => {
    if (tumorName === '-') return;
    if (!tumors.includes(tumorName)) {
      setTumors(prev => [...prev, tumorName].sort());
    }
    setFormData(prev => ({ ...prev, tumorName, indicationName: '' })); // reset indication when tumor changes
    setShowCreateTumorModal(false);
  };

  const handleCreateIndication = (indicationName) => {
    if (indicationName === '-') return;
    if (!indications.includes(indicationName)) {
      setIndications(prev => [...prev, indicationName].sort());
    }
    if (!filteredIndications.includes(indicationName)) {
      setFilteredIndications(prev => [...prev, indicationName].sort());
    }
    setFormData(prev => ({ ...prev, indicationName }));
    setShowCreateIndicationModal(false);
  };

  // ============================================================================
  // HANDLERS
  // ============================================================================
  const handleTemplateSelect = async (template) => {
    if (selectedTemplate?.id === template.id) {
      // Deselect if clicking the same template
      setSelectedTemplate(null);
      setCurrentStep(0);
      setFormData({
        region: DEFAULT_REGION.value,
        regionLabel: DEFAULT_REGION.label,
        asset: "",
        tumorName: "",
        indicationName: "",
        modelName: "",
        assetPhase: "",
        startYear: new Date().getFullYear(),
        numStages: null,
        numLineTherapies: null,
        numEpiFactors: null,
        numEvents: null,
        numFinancialAssumptions: null,
        numSegments: null,
        numDrugClasses: null,
        numTreatmentRegimens: null,
        includeBumpUp: false,
        includeBolus: false,
        includeLOE: false,
        includeInventoryExFactory: false,
        epiBiomarkerNames: [],
        lineTherapyNames: [],
        discountFactorNames: []
      });
      setErrors({});
    } else {
      setSelectedTemplate(template);
      // Set asset phase based on template
      setFormData(prev => ({ ...prev, assetPhase: MODEL_PHASES[template.id] || "" }));
      setCurrentStep(1); // Start at step 1

      // Fetch wizard data - userId should already be loaded at this point
      if (userId) {
        fetchWizardData();
      } else {
        console.error('[CreateModelWizard] UserId not available when template selected');
        setErrorMessage('User information not loaded. Please refresh the page.');
      }
    }
  };

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: null }));
    }
  };

  // Initialize name arrays when moving to Step 3 for GTM
  useEffect(() => {
    if (currentStep === 3 && selectedTemplate?.id === 'gtm') {
      // Generate default line therapy names: 1L, 2L, 3L, 4L, 5L, 6L+
      const lineTherapyDefaults = [];
      const numLines = formData.numLineTherapies || 0;
      for (let i = 1; i <= numLines; i++) {
        if (i === numLines && i >= 6) {
          lineTherapyDefaults.push('6L+');
        } else {
          lineTherapyDefaults.push(`${i}L`);
        }
      }

      setFormData(prev => ({
        ...prev,
        epiBiomarkerNames: prev.epiBiomarkerNames.length === (formData.numEpiFactors || 0)
          ? prev.epiBiomarkerNames
          : Array(formData.numEpiFactors || 0).fill(''),
        lineTherapyNames: prev.lineTherapyNames.length === numLines
          ? prev.lineTherapyNames
          : lineTherapyDefaults,
        discountFactorNames: prev.discountFactorNames.length === (formData.numEvents || 0)
          ? prev.discountFactorNames
          : Array(formData.numEvents || 0).fill('')
      }));
    }
  }, [currentStep, selectedTemplate, formData.numEpiFactors, formData.numLineTherapies, formData.numEvents]);

  // Initialize name arrays when moving to Step 3 for Pipeline
  useEffect(() => {
    if (currentStep === 3 && selectedTemplate?.id === 'pipeline') {
      // Generate default names for each section
      const segmentDefaults = Array.from({ length: formData.numSegments || 0 }, (_, i) => `Segment ${i + 1}`);
      const drugClassDefaults = Array.from({ length: formData.numDrugClasses || 0 }, (_, i) => `Class ${i + 1}`);
      const regimenDefaults = Array.from({ length: formData.numTreatmentRegimens || 0 }, (_, i) => `T${i + 1}`);

      // Generate default line therapy names: 1L, 2L, 3L, 4L, 5L, 6L+
      const lineTherapyDefaults = [];
      const numLines = formData.numLineTherapies || 0;
      for (let i = 1; i <= numLines; i++) {
        if (i === numLines && i >= 6) {
          lineTherapyDefaults.push('6L+');
        } else {
          lineTherapyDefaults.push(`${i}L`);
        }
      }

      setFormData(prev => ({
        ...prev,
        epiBiomarkerNames: prev.epiBiomarkerNames.length === (formData.numEpiFactors || 0)
          ? prev.epiBiomarkerNames
          : Array(formData.numEpiFactors || 0).fill(''),
        lineTherapyNames: prev.lineTherapyNames.length === numLines
          ? prev.lineTherapyNames
          : lineTherapyDefaults,
        discountFactorNames: prev.discountFactorNames.length === (formData.numEvents || 0)
          ? prev.discountFactorNames
          : Array(formData.numEvents || 0).fill(''),
        segmentNames: prev.segmentNames.length === (formData.numSegments || 0)
          ? prev.segmentNames
          : segmentDefaults,
        drugClassNames: prev.drugClassNames.length === (formData.numDrugClasses || 0)
          ? prev.drugClassNames
          : drugClassDefaults,
        treatmentRegimenNames: prev.treatmentRegimenNames.length === (formData.numTreatmentRegimens || 0)
          ? prev.treatmentRegimenNames
          : regimenDefaults,
        treatmentRegimenTracking: prev.treatmentRegimenTracking.length === (formData.numTreatmentRegimens || 0)
          ? prev.treatmentRegimenTracking
          : Array(formData.numTreatmentRegimens || 0).fill(false),
        treatmentRegimenClass: prev.treatmentRegimenClass.length === (formData.numTreatmentRegimens || 0)
          ? prev.treatmentRegimenClass
          : Array(formData.numTreatmentRegimens || 0).fill('Class 1')
      }));
    }
  }, [currentStep, selectedTemplate, formData.numEpiFactors, formData.numLineTherapies, formData.numEvents, formData.numSegments, formData.numDrugClasses, formData.numTreatmentRegimens]);

  const handleArrayChange = (arrayName, index, value) => {
    setFormData(prev => {
      const newArray = [...prev[arrayName]];
      newArray[index] = value;
      return { ...prev, [arrayName]: newArray };
    });
  };

  const handleRevenueTrackingChange = (index, checked) => {
    setFormData(prev => {
      const currentTrackedCount = prev.treatmentRegimenTracking.filter(t => t).length;

      // If trying to check and already at limit of 4, prevent it
      if (checked && currentTrackedCount >= 4) {
        setErrorMessage('Maximum 4 regimens can be tracked for revenue');
        setTimeout(() => setErrorMessage(null), 3000);
        return prev;
      }

      const newArray = [...prev.treatmentRegimenTracking];
      newArray[index] = checked;
      return { ...prev, treatmentRegimenTracking: newArray };
    });
  };

  const validateStep1 = () => {
    const newErrors = {};
    if (!formData.asset.trim()) {
      newErrors.asset = "Asset name is required";
    } else if (!assets.includes(formData.asset)) {
      newErrors.asset = "Please select an asset from the dropdown or create a new one";
    }
    if (!formData.tumorName.trim()) newErrors.tumorName = "Tumor is required";
    if (!formData.indicationName.trim()) newErrors.indicationName = "Indication is required";
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleContinue = async () => {
    if (currentStep === 1) {
      if (validateStep1()) {
        // Check for duplicate model before proceeding to Step 2
        const modelPhase = selectedTemplate?.id === 'gtm' ? 'INLINE' : 'PIPELINE';
        const existingModel = models.find(model =>
          model.asset === formData.asset &&
          model.indication === formData.tumorName &&
          model.sub_indication === formData.indicationName &&
          model.model_phase === modelPhase
        );

        if (existingModel) {
          // Show custom modal instead of browser confirm
          setDuplicateModelInfo({
            asset: formData.asset,
            tumor: formData.tumorName,
            indication: formData.indicationName,
            type: modelPhase
          });
          setShowDuplicateModal(true);
          return; // Wait for user action from modal
        }

        setCurrentStep(2);
      }
    } else if (currentStep === 2) {
      setCurrentStep(3);
    } else if (currentStep === 3) {
      // Moving from Step 3 to Step 4 - Make API call to create model
      setCreatingModel(true);
      setErrorMessage(null);

      try {
        // Build API payload
        const payload = buildAPIPayload(formData, userId, selectedTemplate?.id);

        console.log('[CreateModelWizard] API Request Payload:', JSON.stringify(payload, null, 2));

        // Get access token
        const token = await getAccessToken();
        if (!token) {
          throw new Error('Authentication token not available');
        }

        // Make API call
        const data = await createNewModel(token, payload);
        console.log('[CreateModelWizard] API Response:', data);

        // Check for success in new response structure
        if (!data.success) {
          throw new Error(data.message || 'Model creation failed');
        }

        // Store model info and navigate to Model Library
        setCreatingModel(false);

        // Navigate to Model Library to show the request status
        navigate('/model-management', {
          state: {
            fromCreate: true,
            modelUuid: data.model_uuid,
            modelName: data.model_name
          }
        });

      } catch (error) {
        console.error('[CreateModelWizard] Model creation failed:', error);
        setErrorMessage(
          error.message || 'Failed to create model. Please try again.'
        );
        setCreatingModel(false);
      }
    }
  };

  const handlePrevious = () => {
    if (currentStep > 1 && currentStep <= 4) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleBack = () => {
    navigate(-1);
  };

  const handleDownload = async () => {
    if (!downloadUrl) {
      setErrorMessage('Download URL not available. Please try creating the model again.');
      return;
    }

    setDownloading(true);

    try {
      // Fetch the file as a blob to apply custom filename
      const blob = await downloadPresignedFile(downloadUrl);

      // Create object URL from blob
      const blobUrl = window.URL.createObjectURL(blob);

      // Trigger file download with custom name
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `${formData.modelName}.xlsm`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      // Clean up the blob URL
      window.URL.revokeObjectURL(blobUrl);

      // Reset form after successful download
      setTimeout(() => {
        setDownloading(false);
        setCurrentStep(0);
        setSelectedTemplate(null);
        setDownloadUrl(null);
        setFormData({
          region: DEFAULT_REGION.value,
          regionLabel: DEFAULT_REGION.label,
          asset: '',
          assetPhase: '',
          tumorName: '',
          indicationName: '',
          modelName: '',
          startYear: new Date().getFullYear(),
          numEpiFactors: null,
          numLineTherapies: null,
          numStages: null,
          numEvents: null,
          numFinancialAssumptions: null,
          numSegments: null,
          numDrugClasses: null,
          numTreatmentRegimens: null,
          includeBumpUp: false,
          includeBolus: false,
          includeLOE: false,
          includeInventoryExFactory: false,
          epiBiomarkerNames: [],
          lineTherapyNames: [],
          discountFactorNames: [],
          segmentNames: [],
          drugClassNames: [],
          treatmentRegimenNames: [],
          treatmentRegimenTracking: [],
          treatmentRegimenClass: []
        });
        setErrors({});
      }, 1000);

    } catch (error) {
      console.error('[CreateModelWizard] Download failed:', error);
      setErrorMessage('Failed to download file. Please try again.');
      setDownloading(false);
    }
  };

  const handleDuplicateModalProceed = () => {
    setShowDuplicateModal(false);
    setDuplicateModelInfo(null);
    setCurrentStep(2);
  };

  const handleDuplicateModalCancel = () => {
    setShowDuplicateModal(false);
    setDuplicateModelInfo(null);
  };

  // ============================================================================
  // HELPER FUNCTIONS
  // ============================================================================
  const renderIcon = (iconName) => {
    switch (iconName) {
      case "LuChartNoAxesCombined":
        return <LuChartNoAxesCombined size={48} />;
      case "PiFlask":
        return <PiFlask size={48} />;
      default:
        return null;
    }
  };

  const getContextText = () => {
    if (!selectedTemplate) return "Select Template";
    if (currentStep === 1) return "Step 1 of 3";
    if (currentStep === 2) return "Step 2 of 3";
    if (currentStep === 3) return "Step 3 of 3";
    if (currentStep === 4) return "Model Created";
    return "Configure Model";
  };

  const contextText = getContextText();

  // ============================================================================
  // RENDER
  // ============================================================================
  return (
    <LoggedInParent active="model">
      <div className="ra-container create-model-wizard">
        {/* Page Header */}
        <div className="ra-header">
          <button className="ra-back" onClick={handleBack} aria-label="Go back">
            <LuArrowLeft size={16} />
            Back
          </button>
          <h1 className="ra-title">
            <span className="ra-title-primary">Create New Model</span>
            <div className="ra-header-divider"></div>
            <span className="ra-title-secondary">{contextText}</span>
          </h1>

          {/* Header buttons */}
          <div className="ra-header-buttons">
            {/* <button
              className="ra-history-btn"
              onClick={() => console.log('Download Template clicked')}
              title="Download Template"
              aria-label="Download Template"
            >
              <LuDownload size={18} />
              <span>Download Template</span>
            </button> */}
            <button
              className="ra-history-btn"
              onClick={() => navigate("/model-management")}
              title="View Model Library"
              aria-label="View Model Library"
            >
              <LuFolderTree size={18} />
              <span>Model Library</span>
            </button>
          </div>
        </div>

        {/* Show loading overlay if userId is still loading */}
        {userIdLoading && (
          <div className="cmw-loading-overlay">
            <div className="cmw-loading-content">
              <div className="cmw-loading-spinner"></div>
              <p className="cmw-loading-text">Loading user information...</p>
            </div>
          </div>
        )}

        {/* Decomposition Tree Layout */}
        <div className="ra-decomposition-tree">

          {/* Left Column: Template Cards */}
          <div className="ra-tree-column ra-template-cards-column">
            {MODEL_TEMPLATES.map((template, index) => {
              const order = selectedTemplate?.id === template.id ? 0 : index + 1;
              const isDisabled = template.disabled || userIdLoading;

              return (
                <div
                  key={template.id}
                  className="ra-template-card-wrapper"
                  style={{ order: order }}
                >
                  <div
                    className={`ra-template-type-card ${selectedTemplate?.id === template.id ? 'is-selected' : ''
                      } ${selectedTemplate && selectedTemplate.id !== template.id ? 'is-faded' : ''
                      } ${isDisabled ? 'is-disabled' : ''
                      }`}
                    onClick={() => !isDisabled && handleTemplateSelect(template)}
                    style={{
                      cursor: isDisabled ? 'not-allowed' : 'pointer',
                      opacity: userIdLoading ? 0.6 : 1
                    }}
                  >
                    <div className="ra-template-card-icon">
                      {renderIcon(template.icon)}
                    </div>
                    <div className="ra-template-card-content">
                      <h3 className="ra-template-card-title">{template.label}</h3>
                      <p className="ra-template-card-desc">{template.description}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right Column: Instructions or Form */}
          <div className="ra-tree-column ra-right-content-column">
            {!selectedTemplate || currentStep === 0 ? (
              /* Instructions Panel - Before Selection */
              <div className="ra-instructions-panel">
                <div className="ra-instructions-header">
                  <LuChartNoAxesCombined size={20} />
                  <h2>How to Create Your Forecasting Model</h2>
                </div>
                <div className="ra-instructions-content">
                  <div className="ra-instruction-step">
                    <div className="ra-step-number">1</div>
                    <div className="ra-step-text">
                      <h4>Select Template Type</h4>
                      <p>Choose GTM Model for in-market brands or Pipeline Model for pre-launch assets.</p>
                    </div>
                  </div>
                  <div className="ra-instruction-step">
                    <div className="ra-step-number">2</div>
                    <div className="ra-step-text">
                      <h4>Enter Model Information</h4>
                      <p>Provide basic details like asset name, tumor type, and indication.</p>
                    </div>
                  </div>
                  <div className="ra-instruction-step">
                    <div className="ra-step-number">3</div>
                    <div className="ra-step-text">
                      <h4>Configure Parameters</h4>
                      <p>Set structural assumptions including stages, therapies, and epidemiology factors.</p>
                    </div>
                  </div>
                  <div className="ra-instruction-step">
                    <div className="ra-step-number">4</div>
                    <div className="ra-step-text">
                      <h4>Download Template</h4>
                      <p>Generate and download your customized Excel template ready for forecasting.</p>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* Configuration Steps - After Selection */
              <div className="ra-step-content">
                {/* Error Banner */}
                {errorMessage && (
                  <div style={{
                    backgroundColor: '#fee2e2',
                    border: '1px solid #ef4444',
                    borderRadius: '8px',
                    padding: '16px',
                    marginBottom: '24px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1 }}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="8" x2="12" y2="12"></line>
                        <line x1="12" y1="16" x2="12.01" y2="16"></line>
                      </svg>
                      <span style={{ color: '#991b1b', fontWeight: 500 }}>{errorMessage}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        onClick={() => window.location.reload()}
                        style={{
                          padding: '8px 16px',
                          backgroundColor: '#ef4444',
                          color: 'white',
                          border: 'none',
                          borderRadius: '6px',
                          fontSize: '14px',
                          fontWeight: 500,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        Refresh Page
                      </button>
                      <button
                        onClick={() => setErrorMessage(null)}
                        style={{
                          padding: '8px 12px',
                          backgroundColor: 'transparent',
                          color: '#991b1b',
                          border: '1px solid #ef4444',
                          borderRadius: '6px',
                          fontSize: '14px',
                          fontWeight: 500,
                          cursor: 'pointer'
                        }}
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 1: Model Information */}
                {currentStep === 1 && (
                  <>
                    <div className="ra-step-header">
                      <h2 className="ra-step-title">Model Information</h2>
                      <p className="ra-step-subtitle">Provide basic details about your forecasting model</p>
                    </div>

                    <div className="ra-step1-filters">
                      <div className="ra-filter-group">
                        <label className="ra-filter-label">REGION <span style={{ color: '#ef4444' }}>*</span></label>
                        <input
                          type="text"
                          className="ra-filter-input"
                          value={formData.regionLabel}
                          disabled
                          style={{ background: '#f3f4f6', cursor: 'not-allowed' }}
                        />
                        <span style={{ fontSize: '11px', color: '#9ca3af', marginTop: '4px' }}>
                          Region is currently fixed to United States
                        </span>
                      </div>

                      <div className="ra-filter-group">
                        <label className="ra-filter-label">ASSET NAME <span style={{ color: '#ef4444' }}>*</span></label>
                        <CreatableInput
                          value={formData.asset}
                          onChange={(value) => handleChange('asset', value)}
                          options={assets}
                          placeholder={loadingData ? "Loading assets..." : "Select asset..."}
                          className="ra-filter-input"
                          disabled={loadingData}
                          error={errors.asset}
                          allowCreate={false}
                        />
                        <button
                          type="button"
                          className="ra-add-new-link"
                          onClick={() => setShowCreateAssetModal(true)}
                          disabled={loadingData}
                        >
                          + New Asset
                        </button>
                      </div>

                      <div className="ra-filter-group">
                        <label className="ra-filter-label">MODEL PHASE <span style={{ color: '#ef4444' }}>*</span></label>
                        <input
                          type="text"
                          className="ra-filter-input"
                          value={
                            selectedTemplate?.id === 'gtm'
                              ? MODEL_PHASES.gtm
                              : selectedTemplate?.id === 'pipeline'
                                ? MODEL_PHASES.pipeline
                                : formData.assetPhase || ''
                          }
                          disabled
                          placeholder="Auto-populated based on template"
                          style={{ background: '#f3f4f6', cursor: 'not-allowed' }}
                        />
                      </div>

                      <div className="ra-filter-group">
                        <label className="ra-filter-label">TUMOR <span style={{ color: '#ef4444' }}>*</span></label>
                        <CreatableInput
                          value={formData.tumorName}
                          onChange={(value) => handleChange('tumorName', value)}
                          onCreate={handleCreateTumor}
                          options={tumors}
                          placeholder={loadingData ? "Loading tumors..." : "Select or type tumor..."}
                          className="ra-filter-input"
                          disabled={loadingData}
                          error={errors.tumorName}
                          allowCreate={true}
                        />
                        <button
                          type="button"
                          className="ra-add-new-link"
                          onClick={() => setShowCreateTumorModal(true)}
                          disabled={loadingData}
                        >
                          + New Tumor
                        </button>
                      </div>

                      <div className="ra-filter-group">
                        <label className="ra-filter-label">INDICATION <span style={{ color: '#ef4444' }}>*</span></label>
                        <CreatableInput
                          value={formData.indicationName}
                          onChange={(value) => handleChange('indicationName', value)}
                          onCreate={handleCreateIndication}
                          options={filteredIndications}
                          placeholder={loadingData ? "Loading indications..." : "Select or type sub-indication..."}
                          className="ra-filter-input"
                          disabled={loadingData}
                          error={errors.indicationName}
                          allowCreate={true}
                        />
                        <button
                          type="button"
                          className="ra-add-new-link"
                          onClick={() => setShowCreateIndicationModal(true)}
                          disabled={loadingData}
                        >
                          + New Indication
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'center', marginTop: '24px' }}>
                      <button
                        className="ra-btn ra-btn-primary ra-btn-large"
                        onClick={handleContinue}
                      >
                        Continue
                        <LuArrowRight size={16} />
                      </button>
                    </div>
                  </>
                )}

                {/* STEP 2: Model Configuration */}
                {currentStep === 2 && (
                  <>
                    <div className="ra-step-header">
                      <h2 className="ra-step-title">Model Configuration</h2>
                      <p className="ra-step-subtitle">Set structural parameters for your forecasting model</p>
                    </div>

                    {selectedTemplate?.id === 'gtm' ? (
                      /* GTM Template Fields */
                      <div className="ra-step1-filters">
                        <div className="ra-filter-group">
                          <label className="ra-filter-label">MODEL START YEAR <span style={{ color: '#ef4444' }}>*</span></label>
                          <input
                            type="number"
                            className="ra-filter-input"
                            value={formData.startYear}
                            onChange={(e) => handleChange('startYear', parseInt(e.target.value))}
                            min="2020"
                            max="2050"
                            placeholder="Enter start year"
                          />
                        </div>

                        <div className="ra-filter-group">
                          <label className="ra-filter-label">NO. OF EPIDEMIOLOGY BIOMARKERS <span style={{ color: '#ef4444' }}>*</span></label>
                          <CreatableInput
                            value={formData.numEpiFactors ? String(formData.numEpiFactors) : ""}
                            onChange={(val) => handleChange('numEpiFactors', val ? parseInt(val) : null)}
                            options={['1', '2', '3', '4']}
                            placeholder="Select"
                            className="ra-filter-input"
                            allowCreate={false}
                          />
                        </div>

                        <div className="ra-filter-group">
                          <label className="ra-filter-label">NO. OF LINE OF THERAPY <span style={{ color: '#ef4444' }}>*</span></label>
                          <CreatableInput
                            value={formData.numLineTherapies ? String(formData.numLineTherapies) : ""}
                            onChange={(val) => handleChange('numLineTherapies', val ? parseInt(val) : null)}
                            options={['1', '2', '3', '4', '5', '6']}
                            placeholder="Select"
                            className="ra-filter-input"
                            allowCreate={false}
                          />
                        </div>

                        <div className="ra-filter-group">
                          <label className="ra-filter-label">NO. OF EPIDEMIOLOGICAL DISCOUNT FACTOR <span style={{ color: '#ef4444' }}>*</span></label>
                          <CreatableInput
                            value={formData.numEvents ? String(formData.numEvents) : ""}
                            onChange={(val) => handleChange('numEvents', val ? parseInt(val) : null)}
                            options={['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']}
                            placeholder="Select"
                            className="ra-filter-input"
                            allowCreate={false}
                          />
                        </div>
                      </div>
                    ) : (
                      /* Pipeline Template Fields */
                      <div className="ra-step1-filters">
                        <div className="ra-filter-group">
                          <label className="ra-filter-label">MODEL START YEAR <span style={{ color: '#ef4444' }}>*</span></label>
                          <input
                            type="number"
                            className="ra-filter-input"
                            value={formData.startYear}
                            onChange={(e) => handleChange('startYear', parseInt(e.target.value))}
                            min="2020"
                            max="2050"
                            placeholder="Enter start year"
                          />
                        </div>

                        <div className="ra-filter-group">
                          <label className="ra-filter-label">NO. OF EPIDEMIOLOGY BIOMARKERS <span style={{ color: '#ef4444' }}>*</span></label>
                          <CreatableInput
                            value={formData.numEpiFactors ? String(formData.numEpiFactors) : ""}
                            onChange={(val) => handleChange('numEpiFactors', val ? parseInt(val) : null)}
                            options={['1', '2', '3', '4']}
                            placeholder="Select"
                            className="ra-filter-input"
                            allowCreate={false}
                          />
                        </div>

                        <div className="ra-filter-group">
                          <label className="ra-filter-label">NO. OF LINE OF THERAPY <span style={{ color: '#ef4444' }}>*</span></label>
                          <CreatableInput
                            value={formData.numLineTherapies ? String(formData.numLineTherapies) : ""}
                            onChange={(val) => handleChange('numLineTherapies', val ? parseInt(val) : null)}
                            options={['1', '2', '3', '4', '5', '6']}
                            placeholder="Select"
                            className="ra-filter-input"
                            allowCreate={false}
                          />
                        </div>

                        <div className="ra-filter-group">
                          <label className="ra-filter-label">NO. OF EPIDEMIOLOGICAL DISCOUNT FACTOR <span style={{ color: '#ef4444' }}>*</span></label>
                          <CreatableInput
                            value={formData.numEvents ? String(formData.numEvents) : ""}
                            onChange={(val) => handleChange('numEvents', val ? parseInt(val) : null)}
                            options={['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']}
                            placeholder="Select"
                            className="ra-filter-input"
                            allowCreate={false}
                          />
                        </div>

                        <div className="ra-filter-group">
                          <label className="ra-filter-label">NO. OF SEGMENTS <span style={{ color: '#ef4444' }}>*</span></label>
                          <CreatableInput
                            value={formData.numSegments ? String(formData.numSegments) : ""}
                            onChange={(val) => handleChange('numSegments', val ? parseInt(val) : null)}
                            options={['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']}
                            placeholder="Select"
                            className="ra-filter-input"
                            allowCreate={false}
                          />
                        </div>

                        <div className="ra-filter-group">
                          <label className="ra-filter-label">NO. OF DRUG CLASSES <span style={{ color: '#ef4444' }}>*</span></label>
                          <CreatableInput
                            value={formData.numDrugClasses ? String(formData.numDrugClasses) : ""}
                            onChange={(val) => handleChange('numDrugClasses', val ? parseInt(val) : null)}
                            options={['1', '2', '3', '4']}
                            placeholder="Select"
                            className="ra-filter-input"
                            allowCreate={false}
                          />
                        </div>

                        <div className="ra-filter-group">
                          <label className="ra-filter-label">NO. OF TREATMENT REGIMENS <span style={{ color: '#ef4444' }}>*</span></label>
                          <CreatableInput
                            value={formData.numTreatmentRegimens ? String(formData.numTreatmentRegimens) : ""}
                            onChange={(val) => handleChange('numTreatmentRegimens', val ? parseInt(val) : null)}
                            options={['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20']}
                            placeholder="Select"
                            className="ra-filter-input"
                            allowCreate={false}
                          />
                        </div>
                      </div>
                    )}

                    <div className="ra-wizard-controls">
                      <button
                        className="ra-btn ra-btn-secondary ra-btn-large"
                        onClick={handlePrevious}
                      >
                        <LuArrowLeft size={16} />
                        Back
                      </button>
                      <button
                        className="ra-btn ra-btn-primary ra-btn-large"
                        onClick={handleContinue}
                      >
                        Continue
                        <LuArrowRight size={16} />
                      </button>
                    </div>
                  </>
                )}

                {/* STEP 3: Optional Components & Download */}
                {currentStep === 3 && (
                  <>
                    {selectedTemplate?.id === 'gtm' ? (
                      /* GTM Template - Name Configuration */
                      <>
                        <div className="ra-step-header">
                          <h2 className="ra-step-title">Name Configuration</h2>
                          <p className="ra-step-subtitle">Provide names for each parameter in your model</p>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', marginBottom: '24px' }}>
                          {/* Epidemiology Biomarkers */}
                          {formData.numEpiFactors > 0 && (
                            <div>
                              <h3 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--data-ink)', marginBottom: '12px' }}>
                                Epidemiology Biomarkers ({formData.numEpiFactors})
                              </h3>
                              <div className="ra-step1-filters">
                                {Array.from({ length: formData.numEpiFactors }, (_, i) => (
                                  <div key={`epi-${i}`} className="ra-filter-group">
                                    <label className="ra-filter-label">BIOMARKER {i + 1} <span style={{ color: '#ef4444' }}>*</span></label>
                                    <input
                                      type="text"
                                      className="ra-filter-input"
                                      value={formData.epiBiomarkerNames[i] || ''}
                                      onChange={(e) => handleArrayChange('epiBiomarkerNames', i, e.target.value)}
                                      placeholder={`Enter biomarker ${i + 1} name`}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Line of Therapy */}
                          {formData.numLineTherapies > 0 && (
                            <div>
                              <h3 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--data-ink)', marginBottom: '12px' }}>
                                Line of Therapy ({formData.numLineTherapies})
                              </h3>
                              <div className="ra-step1-filters">
                                {Array.from({ length: formData.numLineTherapies }, (_, i) => (
                                  <div key={`line-${i}`} className="ra-filter-group">
                                    <label className="ra-filter-label">LINE {i + 1} <span style={{ color: '#ef4444' }}>*</span></label>
                                    <input
                                      type="text"
                                      className="ra-filter-input"
                                      value={formData.lineTherapyNames[i] || ''}
                                      onChange={(e) => handleArrayChange('lineTherapyNames', i, e.target.value)}
                                      placeholder={`Enter line ${i + 1} name`}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Epidemiological Discount Factors */}
                          {formData.numEvents > 0 && (
                            <div>
                              <h3 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--data-ink)', marginBottom: '12px' }}>
                                Epidemiological Discount Factors ({formData.numEvents})
                              </h3>
                              <div className="ra-step1-filters">
                                {Array.from({ length: formData.numEvents }, (_, i) => (
                                  <div key={`discount-${i}`} className="ra-filter-group">
                                    <label className="ra-filter-label">FACTOR {i + 1} <span style={{ color: '#ef4444' }}>*</span></label>
                                    <input
                                      type="text"
                                      className="ra-filter-input"
                                      value={formData.discountFactorNames[i] || ''}
                                      onChange={(e) => handleArrayChange('discountFactorNames', i, e.target.value)}
                                      placeholder={`Enter factor ${i + 1} name`}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="ra-wizard-controls">
                          <button
                            className="ra-btn ra-btn-secondary ra-btn-large"
                            onClick={handlePrevious}
                            disabled={creatingModel}
                          >
                            <LuArrowLeft size={16} />
                            Back
                          </button>
                          <button
                            className="ra-btn ra-btn-primary ra-btn-large"
                            onClick={handleContinue}
                            disabled={creatingModel}
                          >
                            {creatingModel ? 'Creating Model...' : (
                              <>
                                Create Model
                                <LuArrowRight size={16} />
                              </>
                            )}
                          </button>
                        </div>
                      </>
                    ) : (
                      /* Pipeline Template - Name Configuration */
                      <>
                        <div className="ra-step-header">
                          <h2 className="ra-step-title">Configure Names</h2>
                          <p className="ra-step-subtitle">Provide names for each component based on your selections</p>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', marginBottom: '24px' }}>
                          {/* Epidemiology Biomarkers */}
                          {formData.numEpiFactors > 0 && (
                            <div>
                              <h3 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--data-ink)', marginBottom: '12px' }}>
                                Epidemiology Biomarkers ({formData.numEpiFactors})
                              </h3>
                              <div className="ra-step1-filters">
                                {Array.from({ length: formData.numEpiFactors }, (_, i) => (
                                  <div key={`biomarker-${i}`} className="ra-filter-group">
                                    <label className="ra-filter-label">BIOMARKER {i + 1} <span style={{ color: '#ef4444' }}>*</span></label>
                                    <input
                                      type="text"
                                      className="ra-filter-input"
                                      value={formData.epiBiomarkerNames[i] || ''}
                                      onChange={(e) => handleArrayChange('epiBiomarkerNames', i, e.target.value)}
                                      placeholder={`Enter biomarker ${i + 1} name`}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Line of Therapy */}
                          {formData.numLineTherapies > 0 && (
                            <div>
                              <h3 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--data-ink)', marginBottom: '12px' }}>
                                Line of Therapy ({formData.numLineTherapies})
                              </h3>
                              <div className="ra-step1-filters">
                                {Array.from({ length: formData.numLineTherapies }, (_, i) => (
                                  <div key={`line-${i}`} className="ra-filter-group">
                                    <label className="ra-filter-label">LINE {i + 1} <span style={{ color: '#ef4444' }}>*</span></label>
                                    <input
                                      type="text"
                                      className="ra-filter-input"
                                      value={formData.lineTherapyNames[i] || ''}
                                      onChange={(e) => handleArrayChange('lineTherapyNames', i, e.target.value)}
                                      placeholder={`Enter line ${i + 1} name`}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Epidemiological Discount Factors */}
                          {formData.numEvents > 0 && (
                            <div>
                              <h3 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--data-ink)', marginBottom: '12px' }}>
                                Epidemiological Discount Factors ({formData.numEvents})
                              </h3>
                              <div className="ra-step1-filters">
                                {Array.from({ length: formData.numEvents }, (_, i) => (
                                  <div key={`discount-${i}`} className="ra-filter-group">
                                    <label className="ra-filter-label">FACTOR {i + 1} <span style={{ color: '#ef4444' }}>*</span></label>
                                    <input
                                      type="text"
                                      className="ra-filter-input"
                                      value={formData.discountFactorNames[i] || ''}
                                      onChange={(e) => handleArrayChange('discountFactorNames', i, e.target.value)}
                                      placeholder={`Enter factor ${i + 1} name`}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Segments */}
                          {formData.numSegments > 0 && (
                            <div>
                              <h3 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--data-ink)', marginBottom: '12px' }}>
                                Segments ({formData.numSegments})
                              </h3>
                              <div className="ra-step1-filters">
                                {Array.from({ length: formData.numSegments }, (_, i) => (
                                  <div key={`segment-${i}`} className="ra-filter-group">
                                    <label className="ra-filter-label">SEGMENT {i + 1} <span style={{ color: '#ef4444' }}>*</span></label>
                                    <input
                                      type="text"
                                      className="ra-filter-input"
                                      value={formData.segmentNames[i] || ''}
                                      onChange={(e) => handleArrayChange('segmentNames', i, e.target.value)}
                                      placeholder={`Enter segment ${i + 1} name`}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Drug Classes */}
                          {formData.numDrugClasses > 0 && (
                            <div>
                              <h3 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--data-ink)', marginBottom: '12px' }}>
                                Drug Classes ({formData.numDrugClasses})
                              </h3>
                              <div className="ra-step1-filters">
                                {Array.from({ length: formData.numDrugClasses }, (_, i) => (
                                  <div key={`drugclass-${i}`} className="ra-filter-group">
                                    <label className="ra-filter-label">CLASS {i + 1} <span style={{ color: '#ef4444' }}>*</span></label>
                                    <input
                                      type="text"
                                      className="ra-filter-input"
                                      value={formData.drugClassNames[i] || ''}
                                      onChange={(e) => handleArrayChange('drugClassNames', i, e.target.value)}
                                      placeholder={`Enter class ${i + 1} name`}
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Treatment Regimens - Table Layout */}
                          {formData.numTreatmentRegimens > 0 && (
                            <div>
                              <h3 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--data-ink)', marginBottom: '16px' }}>
                                Treatment Regimens ({formData.numTreatmentRegimens})
                              </h3>
                              <p style={{ fontSize: '14px', color: '#6b7280', marginBottom: '12px' }}>
                                Maximum 4 regimens can be tracked for revenue
                              </p>
                              <div style={{ overflowX: 'auto', border: '1px solid #e5e7eb', borderRadius: '8px' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '600px' }}>
                                  <thead>
                                    <tr style={{ backgroundColor: '#f8f9fa' }}>
                                      <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '14px', fontWeight: 600, color: 'var(--data-ink)', borderBottom: '1px solid #e5e7eb' }}>
                                        Regimen Name
                                      </th>
                                      <th style={{ padding: '12px 16px', textAlign: 'center', fontSize: '14px', fontWeight: 600, color: 'var(--data-ink)', borderBottom: '1px solid #e5e7eb' }}>
                                        Revenue Tracking
                                      </th>
                                      <th style={{ padding: '12px 16px', textAlign: 'left', fontSize: '14px', fontWeight: 600, color: 'var(--data-ink)', borderBottom: '1px solid #e5e7eb' }}>
                                        Drug Class
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {Array.from({ length: formData.numTreatmentRegimens }, (_, i) => (
                                      <tr key={`regimen-${i}`} style={{ borderBottom: i < formData.numTreatmentRegimens - 1 ? '1px solid #e5e7eb' : 'none' }}>
                                        <td style={{ padding: '12px 16px' }}>
                                          <input
                                            type="text"
                                            className="ra-filter-input"
                                            value={formData.treatmentRegimenNames[i] || ''}
                                            onChange={(e) => handleArrayChange('treatmentRegimenNames', i, e.target.value)}
                                            placeholder={`T${i + 1}`}
                                            style={{ margin: 0 }}
                                          />
                                        </td>
                                        <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                                          <input
                                            type="checkbox"
                                            checked={formData.treatmentRegimenTracking[i] || false}
                                            onChange={(e) => handleRevenueTrackingChange(i, e.target.checked)}
                                            style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                                          />
                                        </td>
                                        <td style={{ padding: '12px 16px' }}>
                                          <CreatableInput
                                            value={formData.treatmentRegimenClass[i] || 'Class 1'}
                                            onChange={(value) => handleArrayChange('treatmentRegimenClass', i, value)}
                                            options={formData.drugClassNames}
                                            placeholder="Select class"
                                            className="ra-filter-input"
                                            allowCreate={false}
                                            style={{ margin: 0 }}
                                          />
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="ra-wizard-controls">
                          <button
                            className="ra-btn ra-btn-secondary ra-btn-large"
                            onClick={handlePrevious}
                            disabled={creatingModel}
                          >
                            <LuArrowLeft size={16} />
                            Back
                          </button>
                          <button
                            className="ra-btn ra-btn-primary ra-btn-large"
                            onClick={handleContinue}
                            disabled={creatingModel}
                          >
                            {creatingModel ? 'Creating Model...' : (
                              <>
                                Create Model
                                <LuArrowRight size={16} />
                              </>
                            )}
                          </button>
                        </div>
                      </>
                    )}
                  </>
                )}

                {/* Step 4: Download/Success */}
                {currentStep === 4 && (
                  <div style={{ textAlign: 'center', padding: '60px 40px', maxWidth: '600px', margin: '0 auto' }}>
                    <div className="ra-step-header" style={{ marginBottom: '32px' }}>
                      <h2 className="ra-step-title" style={{ fontSize: '28px', marginBottom: '12px' }}>Model Created Successfully!</h2>
                      <p className="ra-step-subtitle" style={{ fontSize: '16px' }}>Your forecasting model is ready to download</p>
                    </div>

                    <div style={{ background: '#f8f9fa', borderRadius: '12px', padding: '24px', marginBottom: '32px', border: '1px solid #e5e7eb' }}>
                      <div style={{ fontSize: '14px', color: '#6b7280', marginBottom: '8px', fontWeight: 500 }}>Model Name</div>
                      <div style={{ fontSize: '20px', color: 'var(--data-ink)', fontWeight: 600 }}>{formData.modelName}</div>
                    </div>

                    <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
                      <button
                        className="ra-btn ra-btn-secondary ra-btn-large"
                        onClick={handlePrevious}
                      >
                        <LuArrowLeft size={16} />
                        Back
                      </button>
                      <button
                        className="ra-btn ra-btn-primary ra-btn-large"
                        onClick={handleDownload}
                        disabled={downloading}
                      >
                        {downloading ? (
                          'Generating...'
                        ) : (
                          <>
                            <LuDownload size={16} />
                            Download Template
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Background Wave */}
        <div className="ra-wave"></div>

        {/* Create Asset Modal */}
        <CreateAssetModal
          isOpen={showCreateAssetModal}
          onClose={() => setShowCreateAssetModal(false)}
          onCreateAsset={handleCreateAsset}
          loading={creatingAsset}
        />

        {/* Create Tumor Modal */}
        <CreateFieldModal
          isOpen={showCreateTumorModal}
          onClose={() => setShowCreateTumorModal(false)}
          onSave={handleCreateTumor}
          title="Create New Tumor"
          fieldLabel="Tumor Name"
          placeholder="e.g., Breast Cancer"
        />

        {/* Create Indication Modal */}
        <CreateFieldModal
          isOpen={showCreateIndicationModal}
          onClose={() => setShowCreateIndicationModal(false)}
          onSave={handleCreateIndication}
          title="Create New Indication"
          fieldLabel="Indication Name"
          placeholder="e.g., HER2+ eBC"
        />

        {/* Duplicate Model Warning Modal */}
        {showDuplicateModal && duplicateModelInfo && (
          <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.4)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000
          }}>
            <div style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              padding: '24px',
              maxWidth: '420px',
              width: '90%',
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
            }}>
              <h3 style={{
                fontSize: '16px',
                fontWeight: 600,
                marginBottom: '12px',
                color: '#6b7280'
              }}>
                Please Confirm
              </h3>

              <p style={{
                fontSize: '14px',
                color: '#6b7280',
                marginBottom: '8px',
                lineHeight: '1.5'
              }}>
                A model already exists for <strong>{duplicateModelInfo.asset}</strong>, <strong>{duplicateModelInfo.tumor}</strong>, <strong>{duplicateModelInfo.indication}</strong> ({duplicateModelInfo.type}).
              </p>

              <p style={{
                fontSize: '14px',
                color: '#6b7280',
                marginBottom: '20px',
                lineHeight: '1.5'
              }}>
                Do you want to proceed and create a new model?
              </p>

              <div style={{
                display: 'flex',
                gap: '12px',
                justifyContent: 'flex-end'
              }}>
                <button
                  onClick={handleDuplicateModalCancel}
                  style={{
                    padding: '8px 20px',
                    fontSize: '14px',
                    fontWeight: 500,
                    backgroundColor: '#f3f4f6',
                    color: '#374151',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    transition: 'background-color 0.2s'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#e5e7eb'}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#f3f4f6'}
                >
                  No
                </button>
                <button
                  onClick={handleDuplicateModalProceed}
                  style={{
                    padding: '8px 20px',
                    fontSize: '14px',
                    fontWeight: 500,
                    backgroundColor: '#0081C5',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    transition: 'background-color 0.2s'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#006ba1'}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#0081C5'}
                >
                  Yes
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </LoggedInParent>
  );
}

