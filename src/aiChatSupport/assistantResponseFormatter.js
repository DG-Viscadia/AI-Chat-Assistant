export function formatDateTime(dateString) {
  if (!dateString) return "";

  const date = new Date(dateString);
  if (isNaN(date.getTime())) return dateString;

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function formatRecentActivityChunk(items, startIndex = 0, pageSize = 5) {
  const chunk = items.slice(startIndex, startIndex + pageSize);

  if (chunk.length === 0) {
    return "No more recent activity found.";
  }

  const text =
    "Recent activity:\n" +
    chunk
      .map((item, index) => {
        const serialNumber = startIndex + index + 1;
        const activityText = item.text || "No activity text";
        const activityDate = item.date ? ` | ${formatDateTime(item.date)}` : "";
        return `${serialNumber}. ${activityText}${activityDate}`;
      })
      .join("\n");

  const hasMore = startIndex + pageSize < items.length;
  return hasMore ? `${text}\n\nType "more" to see the next 5.` : text;
}

function formatUserDetail(response) {
  const user = response.data;

  return (
    (response.reply || "Tool executed successfully.") +
    `\n\nName: ${user.name || "-"}\n` +
    `Email: ${user.email || "-"}\n` +
    `Organization: ${user.organization || "-"}\n` +
    `Title: ${user.title || "-"}\n` +
    `Status: ${user.status || "-"}`
  );
}

function formatUserTable(response) {
  let finalText = response.reply || "Tool executed successfully.";

  if (!Array.isArray(response.data) || response.data.length === 0) {
    return finalText + "\n\nNo users found.";
  }

  return (
    finalText +
    "\n\n" +
    response.data
      .map(
        (user, index) =>
          `${index + 1}. ${user.name || "-"} | ${user.email || "-"} | ${user.organization || "-"}`
      )
      .join("\n")
  );
}

function formatFavouritesList(response) {
  let finalText = response.reply || "Tool executed successfully.";

  if (!Array.isArray(response.data) || response.data.length === 0) {
    return finalText + "\n\nNo favourites found.";
  }

  return (
    finalText +
    "\n\nFavourite items:\n" +
    response.data
      .map((item, index) => {
        const displayName =
          item.display_name || item.name || item.page_key || "Unnamed item";
        const pinned = item.is_pinned ? ` | Pinned: ${item.is_pinned}` : "";
        const sortOrder =
          item.sort_order !== undefined && item.sort_order !== null
            ? ` | Order: ${item.sort_order}`
            : "";

        return `${index + 1}. ${displayName}${pinned}${sortOrder}`;
      })
      .join("\n")
  );
}

function formatRecentActivityList(response) {
  if (!Array.isArray(response.data) || response.data.length === 0) {
    return (response.reply || "Tool executed successfully.") + "\n\nNo recent activity found.";
  }

  return formatRecentActivityChunk(response.data, 0, 5);
}

function formatUserAccessAssets(response, isFollowUp = false) {
  let finalText = response.reply || "Tool executed successfully.";

  if (!Array.isArray(response.data) || response.data.length === 0) {
    return finalText + "\n\nNo matching user access information found.";
  }

  return (
    finalText +
    "\n\n" +
    response.data
      .map((user, index) => {
        const accessLevel = user.access_level || "both";

        const assetNames =
          Array.isArray(user.assets) && user.assets.length > 0
            ? [
                ...new Set(
                  user.assets
                    .filter((asset) => {
                      if (typeof asset === "object" && asset !== null) {
                        return String(asset.granted || "").toLowerCase() === "yes";
                      }
                      return true;
                    })
                    .map((asset) => {
                      if (typeof asset === "string") return asset;

                      if (typeof asset === "object" && asset !== null) {
                        return (
                          asset.asset ||
                          asset.asset_name ||
                          asset.name ||
                          asset.model_name ||
                          asset.model ||
                          "Unknown Asset"
                        );
                      }

                      return String(asset);
                    })
                )
              ].join(", ")
            : "No assets found";

        const featureText =
          Array.isArray(user.features) && user.features.length > 0
            ? user.features
                .map((feature, idx) => {
                  if (typeof feature === "string") {
                    return `${idx + 1}. ${feature}`;
                  }

                  if (typeof feature === "object" && feature !== null) {
                    const featureName =
                      feature.feature_name ||
                      feature.name ||
                      feature.feature ||
                      "Unknown Feature";

                    const granted =
                      feature.granted !== undefined
                        ? feature.granted
                        : feature.permission || "-";

                    return `${idx + 1}. ${featureName} - ${granted}`;
                  }

                  return `${idx + 1}. ${String(feature)}`;
                })
                .join("\n   ")
            : "No features found";

        let sectionText =
          `${index + 1}. Name: ${user.name || "-"}\n` +
          `   Email: ${user.email || "-"}\n`;

        if (accessLevel === "asset") {
          sectionText += `   Assets: ${assetNames}\n`;
          if (!isFollowUp) {
            sectionText += `   \nWould you like to see feature-level access?`;
          }
        } else if (accessLevel === "feature") {
          sectionText += `   Features:\n   ${featureText}\n`;
          if (!isFollowUp) {
            sectionText += `   \nWould you like to see asset-level access?`;
          }
        } else {
          sectionText += `   Assets: ${assetNames}\n`;
          sectionText += `   Features:\n   ${featureText}`;
        }

        return sectionText;
      })
      .join("\n\n")
  );
}

function formatUsersByAssetAccess(response) {
  let finalText = response.reply || "Tool executed successfully.";

  if (!Array.isArray(response.data) || response.data.length === 0) {
    return finalText + "\n\nNo matching users found.";
  }

  return (
    finalText +
    "\n\n" +
    response.data
      .map((user, index) => {
        return (
          `${index + 1}. Name: ${user.name || "-"}\n` +
          `   Email: ${user.email || "-"}`
        );
      })
      .join("\n\n")
  );
}
function formatSpecificAccessCheck(response) {
  let finalText = response.reply || "Tool executed successfully.";

  if (!Array.isArray(response.data) || response.data.length === 0) {
    return finalText + "\n\nNo matching result found.";
  }

  return (
    finalText +
    "\n\n" +
    response.data
      .map((item, index) => {
        const answer = item.has_access ? "Yes" : "No";
        return (
          `${index + 1}. Name: ${item.name || "-"}\n` +
          `   Email: ${item.email || "-"}\n` +
          `   ${item.access_type === "asset" ? "Asset" : "Feature"}: ${item.access_name || "-"}\n` +
          `   Access: ${answer}`
        );
      })
      .join("\n\n")
  );
}
function formatUsersByFeatureAccess(response) {
  let finalText = response.reply || "Tool executed successfully.";

  if (!Array.isArray(response.data) || response.data.length === 0) {
    return finalText + "\n\nNo matching users found.";
  }

  return (
    finalText +
    "\n\n" +
    response.data
      .map((user, index) => {
        return (
          `${index + 1}. Name: ${user.name || "-"}\n` +
          `   Email: ${user.email || "-"}`
        );
      })
      .join("\n\n")
  );
}

function formatAccessCatalog(response) {
  const data = response.data || {};
  const assets = Array.isArray(data.assets) ? data.assets : [];
  const features = Array.isArray(data.features) ? data.features : [];

  return (
    (response.reply || "Tool executed successfully.") +
    `\n\nAssets:\n${assets.length ? assets.map((a, i) => `${i + 1}. ${a}`).join("\n") : "No assets found."}` +
    `\n\nFeatures:\n${features.length ? features.map((f, i) => `${i + 1}. ${f}`).join("\n") : "No features found."}`
  );
}

function formatModelDownloadReady(response) {
  const finalText = response.reply || "I found the requested model download.";
  const data = response.data;

  if (!data || Array.isArray(data)) {
    return finalText;
  }

  return (
    finalText +
    `\n\nModel: ${data.model_name || "-"}\n` +
    `Asset: ${data.asset || "-"}\n` +
    `Indication: ${data.sub_indication || "-"}\n` +
    `Type: ${data.model_type || "-"}`
  );
}

function formatModelDownloadCandidates(response) {
  const finalText = response.reply || "I found multiple matching models.";

  if (!Array.isArray(response.data) || response.data.length === 0) {
    return finalText;
  }

  return (
    finalText +
    "\n\n" +
    response.data
      .map((item, index) => {
        const details = [
          item.asset ? `Asset: ${item.asset}` : "",
          item.sub_indication ? `Indication: ${item.sub_indication}` : "",
          item.model_type ? `Type: ${item.model_type}` : ""
        ].filter(Boolean).join(" | ");

        return `${index + 1}. ${item.model_name || "-"}${details ? ` (${details})` : ""}`;
      })
      .join("\n")
  );
}

function formatModelDownloadCancelled(response) {
  return response.reply || "Okay, I won't download that model.";
}

function formatGenericArray(response) {
  let finalText = response.reply || "Tool executed successfully.";

  if (!Array.isArray(response.data) || response.data.length === 0) {
    return finalText + "\n\nNo data found.";
  }

  return (
    finalText +
    "\n\n" +
    response.data
      .map((item, index) => `${index + 1}. ${JSON.stringify(item)}`)
      .join("\n")
  );
}

function formatGenericObject(response) {
  return (
    (response.reply || "Tool executed successfully.") +
    `\n\n${JSON.stringify(response.data, null, 2)}`
  );
}

const DISPLAY_FORMATTERS = {
  user_detail: formatUserDetail,
  user_table: formatUserTable,
  favourites_list: formatFavouritesList,
  recent_activity_list: formatRecentActivityList,
  user_access_assets: formatUserAccessAssets,
  users_by_asset_access: formatUsersByAssetAccess,
  users_by_feature_access: formatUsersByFeatureAccess,
  access_catalog: formatAccessCatalog,
  specific_access_check: formatSpecificAccessCheck,
  model_download_ready: formatModelDownloadReady,
  model_download_candidates: formatModelDownloadCandidates,
  model_download_cancelled: formatModelDownloadCancelled,
  cycle_query_raw: formatCycleQueryRaw,
  cycle_query_result: formatCycleQueryResult,
  model_query_result: formatModelQueryResult
};

export function formatExecutionResponse(response, isFollowUp = false) {
  const formatter = DISPLAY_FORMATTERS[response.display_type];

  if (formatter) {
    return formatter(response, isFollowUp);
  }

  if (Array.isArray(response.data)) {
    return formatGenericArray(response);
  }

  if (
    response.data &&
    typeof response.data === "object" &&
    !Array.isArray(response.data)
  ) {
    return formatGenericObject(response);
  }

  return response.reply || "Tool executed successfully.";
}

function formatCycleQueryRaw(response) {
  let finalText = response.reply || "Tool executed successfully.";

  if (!Array.isArray(response.data) || response.data.length === 0) {
    return finalText + "\n\nNo cycle/scenario rows found.";
  }

  return (
    finalText +
    `\n\nFetched ${response.data.length} cycle/scenario rows.` +
    "\n\nFirst few rows:\n" +
    response.data
      .slice(0, 5)
      .map((item, index) => `${index + 1}. ${JSON.stringify(item)}`)
      .join("\n")
  );
}
function formatCycleQueryResult(response) {
  let finalText = response.reply || "I found the requested cycle/scenario information.";

  if (response.data === null || response.data === undefined) {
    return finalText + "\n\nNo result found.";
  }

  if (Array.isArray(response.data)) {
    if (response.data.length === 0) {
      return finalText + "\n\nNo matching results found.";
    }

    return (
      finalText +
      "\n\n" +
      response.data
        .map((item, index) => {
          if (typeof item === "string") {
            return `${index + 1}. ${item}`;
          }

          // Format cycle/scenario object nicely
          if (typeof item === "object" && item !== null) {
            const cycle = item.cycle_name || "Unknown";
            const asset = item.asset || "";
            const indication = item.sub_indication || "";
            const status = item.status || "";
            const scenario = item.scenario_name || "";
            
            let details = [];
            if (asset) details.push(`Asset: ${asset}`);
            if (indication) details.push(`Indication: ${indication}`);
            if (status) details.push(`Status: ${status}`);
            if (scenario) details.push(`Scenario: ${scenario}`);
            
            const detailsStr = details.length > 0 ? ` (${details.join(", ")})` : "";
            return `${index + 1}. ${cycle}${detailsStr}`;
          }

          return `${index + 1}. ${JSON.stringify(item)}`;
        })
        .join("\n")
    );
  }

  if (typeof response.data === "object") {
    return finalText + "\n\n" + JSON.stringify(response.data, null, 2);
  }

  return finalText + `\n\n${String(response.data)}`;
}

function formatModelQueryResult(response) {
  const finalText = response.reply || "I found the requested model library information.";

  if (response.data === null || response.data === undefined) {
    return finalText + "\n\nNo result found.";
  }

  if (Array.isArray(response.data)) {
    if (response.data.length === 0) {
      return finalText + "\n\nNo matching results found.";
    }

    return (
      finalText +
      "\n\n" +
      response.data
        .map((item, index) => {
          if (typeof item === "string") {
            return `${index + 1}. ${item}`;
          }

          if (typeof item === "object" && item !== null) {
            const modelName = item.model_name || item.name || item.file_name || "Unknown Model";
            const asset = item.asset || "";
            const region = item.region || "";
            const modelType = item.model_type || "";
            const modelPhase = item.model_phase || "";
            const uploadDate = item.upload_date ? formatDateTime(item.upload_date) : "";

            const details = [];
            if (asset) details.push(`Asset: ${asset}`);
            if (region) details.push(`Region: ${region}`);
            if (modelType) details.push(`Type: ${modelType}`);
            if (modelPhase) details.push(`Phase: ${modelPhase}`);
            if (uploadDate) details.push(`Uploaded: ${uploadDate}`);

            const detailsStr = details.length > 0 ? ` (${details.join(", ")})` : "";
            return `${index + 1}. ${modelName}${detailsStr}`;
          }

          return `${index + 1}. ${JSON.stringify(item)}`;
        })
        .join("\n")
    );
  }

  if (typeof response.data === "object") {
    return finalText + "\n\n" + JSON.stringify(response.data, null, 2);
  }

  return finalText + `\n\n${String(response.data)}`;
}
