# Submission Tracking - Debugging Guide

## Current Issue
Rows are not expanding when clicked, and all cycles show "0/40" submissions.

## What to Check in Browser Console

After refreshing the page, open the browser console (F12) and look for these console groups:

### 1. 🔍 Building Parent Cycles
This shows how cycle metadata is being processed:
- Check if "Matched submission metadata" shows "YES" for each cycle
- Verify the asset counts are correct
- Check if the final total matches expectations

**Expected**: Each cycle should show its own unique submission count

**If all cycles show the same count (like 0/40)**: The matching logic is finding the wrong submission_metadata entry

### 2. 📦 Grouping submissions by cycle  
This shows how submissions are being grouped:
- Check "Total submissions to group" - should match the number of submissions from the API
- Look at the cycle names listed - these are the keys in the children map
- Each cycle should show how many submissions it has

**Expected**: Submissions should be distributed across different cycles

### 3. 👨‍👩‍👧‍👦 Attaching children to parent rows
This is the CRITICAL section:
- Shows which cycle names are available in the children map
- Shows how many children are attached to each parent

**Expected**: Each parent should show "X children" where X > 0

**If all parents show "0 children"**: The cycle names don't match between parent rows and submission data

### 4. ⚠️ Warnings
Look for warnings like:
- "Row 'XYZ' has NO children - will not be expandable"

This confirms which rows cannot expand and why.

## Common Issues & Solutions

### Issue 1: Cycle Names Don't Match
**Symptom**: All parents show "0 children"

**Cause**: The `cycle_name` in `cycle_metadata` doesn't exactly match the `cycle` field in the transformed submissions

**Solution**: Check the console logs to see:
- What cycle names are in the children map (from submissions)
- What cycle names are in the parent rows (from cycle_metadata)
- Look for differences in:
  - Case (e.g., "July'25 LE" vs "july'25 le")
  - Spaces (e.g., "July'25 LE" vs "July'25  LE")
  - Special characters (e.g., "July'25 LE" vs "July'25 LE")

### Issue 2: All Cycles Show Same Count
**Symptom**: All cycles show "0/40" or same number

**Cause**: The matching logic in `parentCycles` is finding the same `submission_metadata` entry for all cycles

**Solution**: Check if:
- `gcm_id` fields are unique across cycles
- `cycle_name` fields are unique
- The matching logic is working correctly

### Issue 3: No Submissions Data
**Symptom**: Children map is empty (size: 0)

**Cause**: The `transformAPIData` function isn't creating submission records correctly

**Solution**: Check the "SubmissionTracking API Response" console group to verify the API is returning data

## Next Steps

1. **Refresh the page** and check the console
2. **Share the console output** with me, specifically:
   - The cycle names from the children map
   - The cycle names from parent rows  
   - Any warnings about "NO children"
3. I'll help fix the exact mismatch

## Quick Fix (If Cycle Names Don't Match)

If you find the cycle names don't match exactly, we need to normalize them. For example, if the API returns "July'25 LE" but the submissions have "july'25 le", we can:

1. Convert all cycle names to lowercase for matching
2. Trim whitespace
3. Normalize special characters

This would be done in the `childrenByCycle` map creation and parent row matching.
