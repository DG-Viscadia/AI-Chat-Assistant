// Mapping of Asset|Indication to Backend Model UUIDs
export const MODEL_IDS = {
    // Datroway
    "Datroway|EGFRm NSCLC": "0c328634-24a7-44c5-b361-64309b1730c6",
    "Datroway|HER2- HR+ mBC": "aa029cf5-94b5-4270-8dc3-9069d39266b2",
    "Datroway|TNBC": "ca8d636c-2216-40ce-865a-3ce23c6182f9",
    "Datroway|Non-AGA": "57e994e0-4143-45cf-99bf-fa34efb0b187",
    "Datroway|TNBC-Extended": "5bac2f8-1896-44e1-b4e3-8cdf09bb73fa",
    "Datroway|ALL": "b4c1f19e-8fbb-43f6-87e1-f7cac4337e3e", // Aggregator
    "Datroway|ACTUALS": "b7dbf340-8532-41d1-a0f1-b307e52bd770",

    // Enhertu
    "Enhertu|HER2+ eBC": "4eb6fc73-8ec9-491c-b739-7353eef7b1f6",
    "Enhertu|HER2mut NSCLC": "aa9a7997-253b-4a1b-b994-c282364365ff",
    "Enhertu|HER2+ mBC": "7005fa2f-15e6-4c54-b14b-c5c5299faf51",
    "Enhertu|HER2+ mEC": "271c285c-0f63-4247-bfc0-92fb0542de32",
    "Enhertu|HER2+ mGC": "70b5c1bb-52af-4e13-81ca-8b2ad650be17",
    "Enhertu|HER2+ TAL": "41a6863d-4f87-4d45-aa8f-c49e016d60ae",
    "Enhertu|HER2Low HR- TNBC": "5fa32f66-2b0e-4ccf-b053-a82fc5e4a19e",
    "Enhertu|HER2Low HR+ mBC": "77b05bb4-102f-4a8d-9c5e-541c1902a69a",
    "Enhertu|ALL": "18898610-ab0f-4ca4-ac5c-56a8a4a13d3e", // Aggregator
    "Enhertu|ACTUALS": "580fbe7d-b30f-4664-ae1e-099da9a24a60",

    // I-DXd
    "I-DXd|ES-SCLC": "f4e9582c-9c85-4b21-ae66-4137a1ed1ec5",

    // HER3-DXd
    "HER3-DXd|NSCLC": "04608048-f59c-4e1a-8921-0eec8b56249b",

    // Forecast Library (Special case, might not be in asset map but in payload)
    "FORECAST_LIBRARY": "efd78894-3b85-490a-b054-d862633f139c"
};
