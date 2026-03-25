# PPT Slide Extraction - Implementation Guide

## How It Works

### Workflow:
1. **API returns 2 URLs**: `pdf_url` and `ppt_url` when report is generated
2. **User views PDF** and selects slides using checkboxes
3. **User clicks "Download"** button
4. **Frontend checks** if `pptUrl` exists:
   - **If YES** → Calls backend API → Backend extracts selected slides → Downloads filtered PPT ✅
   - **If NO** → Renders PDF as images → Creates new PPT → Downloads image-based PPT ⚠️

### Architecture:
```
Frontend (React) ←→ Backend API ←→ PPT Storage
     ↓                   ↓
  PDF Viewer      Extract Slides
  Select Slides   Return Filtered PPT
```

---

## What Was Changed

### 1. `src/utils/pptGenerator.js`
- **`extractSlidesFromPPT()`** - Calls backend `/api/reports/extract-slides` endpoint
- **`generatePPTWithImages()`** - Fallback: creates PPT from PDF images
- **`downloadFromUrl()`** - Downloads full PPT from history page

### 2. `src/pages/ReportAutomation.jsx`
- Added `pdfUrl` and `pptUrl` fields to report history
- Updated `handleDownload()` to use backend extraction (with fallback)
- Updated `handleDownloadReport()` to download full PPT from URL

---

## What Backend Needs to Provide

### 1. Update Report Generation API Response
Add these fields to your existing response:
```json
{
  "report_id": 123,
  "pdf_url": "https://storage.example.com/reports/report_123.pdf",
  "ppt_url": "https://storage.example.com/reports/report_123.pptx",
  "status": "Ready"
}
```

### 2. Create New Endpoint: `POST /api/reports/extract-slides`

**Request:**
```json
{
  "ppt_url": "https://storage.example.com/reports/report_123.pptx",
  "slide_numbers": [1, 3, 5, 7, 12],
  "report_id": 123
}
```

**Response:**
- Binary PPT file containing only the selected slides
- Content-Type: `application/vnd.openxmlformats-officedocument.presentationml.presentation`

**Python Implementation (Recommended):**
```python
from flask import request, send_file
from pptx import Presentation
from io import BytesIO
import requests

@app.route('/api/reports/extract-slides', methods=['POST'])
def extract_slides():
    data = request.get_json()
    ppt_url = data['ppt_url']
    slide_numbers = data['slide_numbers']
    
    # Download original PPT
    response = requests.get(ppt_url)
    prs = Presentation(BytesIO(response.content))
    
    # Create new presentation with selected slides
    new_prs = Presentation()
    for slide_num in sorted(slide_numbers):
        source_slide = prs.slides[slide_num - 1]  # Convert to 0-indexed
        # Copy slide to new presentation
        # (implementation details omitted for brevity)
    
    # Return the filtered PPT
    output = BytesIO()
    new_prs.save(output)
    output.seek(0)
    
    return send_file(output, mimetype='application/vnd.openxmlformats-officedocument.presentationml.presentation')
```

**Required Library:** `pip install python-pptx requests`

---

## Key Points

✅ **Frontend is complete** - will automatically use backend extraction when `pptUrl` is available
✅ **Fallback works** - creates image-based PPT when backend is not available
⚠️ **`pptxgenjs` cannot extract slides** - backend processing is required for editable PPT
⚠️ **Fallback PPT has images only** - not editable, loses animations

---

## Testing

**Without Backend (Fallback):**
1. Run app, generate report, click "View"
2. Select slides, click "Download"
3. PPT downloads with images (because `pptUrl` is null)

**With Backend (Production):**
1. Backend implements endpoint and returns URLs
2. Same steps as above
3. PPT downloads with actual extracted slides (editable)

---

## Next Steps

**Frontend:** ✅ Complete
**Backend:** ⏳ Implement `/api/reports/extract-slides` endpoint

---

**Status**: Frontend Ready | Backend Pending
**Date**: January 11, 2026
