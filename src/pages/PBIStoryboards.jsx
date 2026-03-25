import React from "react";
import LoggedInParent from "../components/LoggedInParent";
import "../styles/PBIStoryboards.css";
import { PiPresentationChart, PiChartBar, PiTrendUp } from "react-icons/pi";
import { useHasFeature } from "../hooks/useGlobalFeatureAccess";

export default function PowerBIStoryboards() {
  // Individual Power BI report URLs for each card
  const hrefLocked = "https://app.powerbi.com/groups/8432e502-aff3-49cd-9ad9-e3ccb1ab4eea/reports/1fb0132c-fcf1-4bd5-9ce8-37d7e35adb0e/ca00450869d3c67885cf?experience=power-bi";
  const hrefInterim = "https://app.powerbi.com/groups/8432e502-aff3-49cd-9ad9-e3ccb1ab4eea/reports/8f422736-fec8-4f54-aeb5-8f7f276acc26/ec86a4985c1873dd9be4?experience=power-bi";
  const hrefWhatIf = "https://app.powerbi.com/groups/8432e502-aff3-49cd-9ad9-e3ccb1ab4eea/reports/1e77e146-d042-4461-8e4a-23e7a6b7cd2c/ec86a4985c1873dd9be4?experience=power-bi";

  // Feature keys: 5=Locked Dashboards, 6=Interim Dashboards, 7=What-if Analysis
  const canLocked  = useHasFeature(5);
  const canInterim = useHasFeature(6);
  const canWhatIf  = useHasFeature(7);

  return (
    <LoggedInParent active="powerbi">
      <div className="pbs-root">
        {/* Title row (matches ReportAutomation header) */}
        <div className="pbs-header">
          <h1 className="pbs-title">Power BI Storyboards</h1>
        </div>

        {/* Card row */}
        <div className="pbs-grid">
            {canLocked ? (
            <a className="pbs-card" href={hrefLocked} target="_blank" rel="noopener noreferrer">
              <div className="pbs-icon-wrapper">
                <PiChartBar className="pbs-icon" />
              </div>
              <div className="pbs-label">Power BI Storyboards <span className="pbs-sub">(Locked)</span></div>
            </a>
          ) : (
            <div className="pbs-card pbs-card--disabled" title="You do not have access to Locked Dashboards">
              <div className="pbs-icon-wrapper">
                <PiChartBar className="pbs-icon" />
              </div>
              <div className="pbs-label">Power BI Storyboards <span className="pbs-sub">(Locked)</span></div>
            </div>
          )}

          {canInterim ? (
            <a className="pbs-card" href={hrefInterim} target="_blank" rel="noopener noreferrer">
              <div className="pbs-icon-wrapper">
                <PiPresentationChart className="pbs-icon" />
              </div>
              <div className="pbs-label">Power BI Storyboards <span className="pbs-sub">(Interim)</span></div>
            </a>
          ) : (
            <div className="pbs-card pbs-card--disabled" title="You do not have access to Interim Dashboards">
              <div className="pbs-icon-wrapper">
                <PiPresentationChart className="pbs-icon" />
              </div>
              <div className="pbs-label">Power BI Storyboards <span className="pbs-sub">(Interim)</span></div>
            </div>
          )}

          {canWhatIf ? (
            <a className="pbs-card" href={hrefWhatIf} target="_blank" rel="noopener noreferrer">
              <div className="pbs-icon-wrapper">
                <PiTrendUp className="pbs-icon" />
              </div>
              <div className="pbs-label">What-if Analysis</div>
            </a>
          ) : (
            <div className="pbs-card pbs-card--disabled" title="You do not have access to What-if Analysis">
              <div className="pbs-icon-wrapper">
                <PiTrendUp className="pbs-icon" />
              </div>
              <div className="pbs-label">What-if Analysis</div>
            </div>
          )}
        </div>

        {/* Decorative wave */}
        <div className="pbs-wave" aria-hidden="true" />
      </div>
    </LoggedInParent>
  );
}
