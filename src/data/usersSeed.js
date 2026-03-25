// Shared seed and constants for Users & Access Management

export const USERS_SEED = [
  { id: 2, name: "Kshitiz Shekhawat", email: "kshitiz.shekhawat@daiichisankyo.com", org: "Daiichi-Sankyo", title: "Director, Forecasting & Business Analytics", bu: "Forecasting", access: "Admin User", geo: "United States", geoCode: "US" },
  { id: 1, name: "Rob Hernandez", email: "rob.hernandez@daiichisankyo.com", org: "Daiichi-Sankyo", title: "Senior Director Forecasting & Business Analytics", bu: "Forecasting", access: "Admin User", geo: "United States", geoCode: "US" },
  { id: 3, name: "Bill Bayona", email: "bill.bayona@daiichisankyo.com", org: "Daiichi-Sankyo", title: "Associate  Director, Forecasting & Financial Planning", bu: "Forecasting", access: "Other", geo: "United States", geoCode: "US" },
  { id: 6, name: "Om Prakash Jangid", email: "om.jangid@viscadia.com", org: "Viscadia", title: "Consultant", bu: "External", access: "Other", geo: "India", geoCode: "IN" },
  { id: 5, name: "Rahul Mittal", email: "rahul.mittal@viscadia.com", org: "Viscadia", title: "Manager", bu: "External", access: "Admin User", geo: "India", geoCode: "IN" },
  { id: 4, name: "Vipul Vaid", email: "vipul.vaid@viscadia.com", org: "Viscadia", title: "Associate Principal", bu: "External", access: "Admin User", geo: "India", geoCode: "IN" },
  // // Added dummy users for expanded Access Management testing
  // { id: 7,  name: "Alice Tan",          email: "alice.tan@daiichisankyo.com",         org: "Daiichi-Sankyo", title: "Analyst, Forecasting", bu: "Forecasting", access: "Admin User", geo: "United States", geoCode: "US" },
  // { id: 8,  name: "Brian Lee",          email: "brian.lee@daiichisankyo.com",         org: "Daiichi-Sankyo", title: "Business Analyst", bu: "Forecasting", access: "Other", geo: "United States", geoCode: "US" },
  // { id: 9,  name: "Carla Gomez",        email: "carla.gomez@viscadia.com",            org: "Viscadia",       title: "Consultant", bu: "External", access: "Other", geo: "United States", geoCode: "US" },
  // { id: 10, name: "David Kumar",        email: "david.kumar@viscadia.com",            org: "Viscadia",       title: "Senior Consultant", bu: "External", access: "Admin User", geo: "India", geoCode: "IN" },
  // { id: 11, name: "Ella Chen",          email: "ella.chen@daiichisankyo.com",         org: "Daiichi-Sankyo", title: "Associate Analyst", bu: "Forecasting", access: "Other", geo: "United States", geoCode: "US" },
  // { id: 12, name: "Farid Malik",        email: "farid.malik@viscadia.com",            org: "Viscadia",       title: "Manager", bu: "External", access: "Admin User", geo: "India", geoCode: "IN" },
  // { id: 13, name: "Grace Patel",        email: "grace.patel@viscadia.com",            org: "Viscadia",       title: "Consultant", bu: "External", access: "Other", geo: "India", geoCode: "IN" },
  // { id: 14, name: "Hiro Watanabe",      email: "hiro.watanabe@daiichisankyo.com",     org: "Daiichi-Sankyo", title: "Forecasting Specialist", bu: "Forecasting", access: "Other", geo: "Japan", geoCode: "JP" },
  // { id: 15, name: "Ivy Johnson",        email: "ivy.johnson@daiichisankyo.com",       org: "Daiichi-Sankyo", title: "Data Scientist", bu: "Forecasting", access: "Admin User", geo: "United States", geoCode: "US" },
  // { id: 16, name: "Jason Smith",        email: "jason.smith@viscadia.com",            org: "Viscadia",       title: "Analyst", bu: "External", access: "Other", geo: "United States", geoCode: "US" },
];

// Master mapping: Asset → Indications (from Access Management)
export const ASSET_INDI_MAP = {
  Enhertu: [
    "HER2+ eBC",
    "HER2+ mBC",
    "HER2+ mEC",
    "HER2+ mGC",
    "HER2Low HR- TNBC",
    "HER2Low HR+ mBC",
    "HER2mut NSCLC",
    "HER2+ TAL",
    "ACTUALS",
    "ALL",
  ],
  Datroway: [
    "EGFRm NSCLC",
    "HER2- HR+ mBC",
    "TNBC",
    "Non-AGA",
    "TNBC-Extended",
    "ACTUALS",
    "ALL",
  ],
  "I-DXd": ["ES-SCLC"],
  "HER3-DXd": ["NSCLC"],
};
