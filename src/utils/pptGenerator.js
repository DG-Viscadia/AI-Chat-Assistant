import pptxgen from 'pptxgenjs';
import { getAccessToken } from '../api/auth';
import { extractReportSlides, downloadPresignedFile } from '../api/apiService';

/**
 * Extract specific slides from an existing PPT file via backend API
 * This is the RECOMMENDED approach for production use
 * @param {Array} selectedSlideNumbers - Array of slide numbers (1-indexed) to extract
 * @param {string} pptUrl - URL to the full PPT file
 * @param {Object} reportConfig - Report configuration including metadata
 * @returns {Promise<void>} - Downloads the extracted PPT
 */
export async function extractSlidesFromPPT(selectedSlideNumbers, pptUrl, reportConfig) {
    try {
        console.log('[PPT Extractor] Starting slide extraction...');
        console.log('[PPT Extractor] PPT URL:', pptUrl);
        console.log('[PPT Extractor] Selected slides:', selectedSlideNumbers);

        // Get authentication token
        const accessToken = await getAccessToken();
        if (!accessToken) {
            throw new Error('Authentication required. Please log in again.');
        }

        // Call backend API to extract slides
        const blob = await extractReportSlides(accessToken, {
            ppt_url: pptUrl,
            slide_numbers: selectedSlideNumbers,
            report_id: reportConfig?.id,
            metadata: {
                category: reportConfig?.configureFilters?.category,
                subCategory: reportConfig?.configureFilters?.subCategory,
                asset: reportConfig?.configureFilters?.asset,
                cycle: reportConfig?.configureFilters?.cycle
            }
        });

        // Generate filename
        const filename = generateFilename(reportConfig);

        console.log('[PPT Extractor] Download starting:', filename);

        // Download the file
        downloadBlob(blob, filename);

        console.log('[PPT Extractor] Extraction completed successfully');
    } catch (error) {
        console.error('[PPT Extractor] Error extracting slides:', error);
        throw new Error(`Failed to extract slides: ${error.message}`);
    }
}

/**
 * Generate PPT with actual slide images from PDF
 * This is a FALLBACK method when PPT URL is not available
 * Creates a new PPT with PDF pages rendered as images
 * @param {Array} selectedSlides - Array of selected slides with rendered images
 * @param {Object} reportConfig - Report configuration
 * @returns {Promise<void>}
 */
export async function generatePPTWithImages(selectedSlides, reportConfig) {
    try {
        console.log('[PPT Generator] Creating PPT from PDF images...');
        console.log('[PPT Generator] Number of slides:', selectedSlides.length);

        const pptx = new pptxgen();

        // Set presentation properties
        pptx.author = 'DSI Platform';
        pptx.company = reportConfig?.configureFilters?.asset || 'DSI Platform';
        pptx.subject = `${reportConfig?.configureFilters?.category || ''} - ${reportConfig?.configureFilters?.subCategory || ''}`;
        pptx.title = generateFilename(reportConfig, false);

        // Set default slide size (16:9)
        pptx.layout = 'LAYOUT_16x9';

        // Add each selected slide as an image
        for (const slideInfo of selectedSlides) {
            const slide = pptx.addSlide();

            // Add the slide image if available
            if (slideInfo.imageDataUrl) {
                slide.addImage({
                    data: slideInfo.imageDataUrl,
                    x: 0,
                    y: 0,
                    w: '100%',
                    h: '100%'
                });
            } else {
                // Fallback: Add text indicating the slide
                slide.addText(
                    `Slide ${slideInfo.pageNumber}`,
                    {
                        x: 1,
                        y: 1,
                        w: 8,
                        h: 1,
                        fontSize: 24,
                        bold: true,
                        align: 'center'
                    }
                );

                if (slideInfo.section) {
                    slide.addText(
                        `Section: ${slideInfo.section}`,
                        {
                            x: 1,
                            y: 2,
                            w: 8,
                            h: 0.5,
                            fontSize: 14,
                            align: 'center'
                        }
                    );
                }
            }
        }

        // Generate filename
        const filename = generateFilename(reportConfig);

        console.log('[PPT Generator] Saving PPT:', filename);

        // Save the presentation
        await pptx.writeFile({ fileName: filename });

        console.log('[PPT Generator] PPT created successfully');
    } catch (error) {
        console.error('[PPT Generator] Error generating PPT:', error);
        throw new Error(`Failed to generate PPT: ${error.message}`);
    }
}

/**
 * Convert PDF page to image data URL
 * This function should be called from the component where PDF.js is available
 * @param {Object} page - PDF.js page object
 * @param {number} scale - Scale factor for rendering (higher = better quality but larger file)
 * @returns {Promise<string>} - Data URL of the rendered page
 */
export async function convertPDFPageToImage(page, scale = 2) {
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');

    canvas.width = viewport.width;
    canvas.height = viewport.height;

    await page.render({
        canvasContext: context,
        viewport: viewport
    }).promise;

    return canvas.toDataURL('image/png');
}

/**
 * Generate a filename based on report configuration
 * @param {Object} reportConfig - Report configuration
 * @param {boolean} includeExtension - Whether to include .pptx extension
 * @returns {string} - Generated filename
 */
function generateFilename(reportConfig, includeExtension = true) {
    const parts = [];

    if (reportConfig?.configureFilters) {
        const { category, subCategory, asset, cycle } = reportConfig.configureFilters;

        // Extract short category name (e.g., "LE" from "LE Storyboards")
        if (category) {
            const categoryShort = category.split(' ')[0];
            parts.push(categoryShort);
        }

        // Clean sub-category name
        if (subCategory) {
            const subCategoryClean = subCategory.replace(/\s+/g, '-');
            parts.push(subCategoryClean);
        }

        // Add asset
        if (asset) {
            parts.push(asset.replace(/\s+/g, '_'));
        }

        // Add cycle
        if (cycle) {
            parts.push(cycle.replace(/\s+/g, '_'));
        }
    }

    // Add timestamp
    const timestamp = new Date().toISOString().split('T')[0];
    parts.push(timestamp);

    const baseName = parts.join('_') || 'Report';
    return includeExtension ? `${baseName}.pptx` : baseName;
}

/**
 * Download a blob as a file
 * @param {Blob} blob - The blob to download
 * @param {string} filename - The filename to use
 */
function downloadBlob(blob, filename) {
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    // Cleanup after a short delay
    setTimeout(() => window.URL.revokeObjectURL(url), 100);
}

/**
 * Download a file from a URL
 * Used for downloading the full PPT from history page
 * @param {string} url - URL to download from
 * @param {string} filename - Filename to save as
 * @returns {Promise<void>}
 */
export async function downloadFromUrl(url, filename) {
    try {
        console.log('[Download] Fetching file from:', url);

        const blob = await downloadPresignedFile(url);
        downloadBlob(blob, filename);

        console.log('[Download] File downloaded successfully:', filename);
    } catch (error) {
        console.error('[Download] Error downloading file:', error);
        throw new Error(`Failed to download file: ${error.message}`);
    }
}
