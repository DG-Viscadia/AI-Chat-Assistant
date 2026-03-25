# PowerShell script to clean up ModelManagement.jsx
# Remove old notification code and add RequestHistoryTable

$filePath = "src\pages\ModelManagement.jsx"
$content = Get-Content $filePath -Raw

# Remove the toast handler functions (lines ~570-608)
# Pattern: from "  // Toast notification handlers" to "  // Filter logic"
$content = $content -replace '(?s)  // Toast notification handlers.*?  // Filter logic', '  // Filter logic'

# Remove old pending request sections and toast rendering (lines ~727-790)
# Pattern: from "        {/* In-Progress Requests */" to end before "</div>\r\n    </LoggedInParent >"
$content = $content -replace '(?s)\s+\{/\* In-Progress Requests \*/\}.*?\{/\* Toast Notifications \*/\}.*?\}\)\)}\s+(?=\s+</div>\s+</LoggedInParent)', ''

# Add RequestHistoryTable before closing tags
$content = $content -replace '(</div>\s+</LoggedInParent >)', @"

        {/* Request History Table */}
        <RequestHistoryTable
          requests={allRequests}
          isLoading={loadingRequests}
          onRefresh={checkRequestStatus}
        />
      $1
"@

# Save the cleaned content
$content | Set-Content $filePath -NoNewline

Write-Host "ModelManagement.jsx cleaned successfully!"
