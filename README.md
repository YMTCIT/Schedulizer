# Schedulizer

Schedulizer is a browser-based weekly planner for classes, duties, and other activities. Import a spreadsheet, choose your classes, and see your timetable update as you make changes.

Everything runs in the browser, including workbook imports and downloads. The app requires no account or database. Refreshing or closing the page clears your schedule. Download a CSV to save your work and reopen it later.

## Run locally

Open `index.html` in your browser. The app uses HTML, CSS, and JavaScript, with the libraries and font included in `assets/`.

If you prefer to use a local server, run this command from the project folder and open [localhost:8000](http://localhost:8000).

```sh
python -m http.server 8000 --bind 127.0.0.1
```

## Build a schedule

1. Under **Import classes**, upload an `.xlsx`, `.xls`, `.xlsm`, or `.csv` file. Use **Excel template** for a workbook with example rows.
2. Click or drag an available card onto the timetable. Click a scheduled card in the item list to remove it. Time overlaps and duplicate subject names or codes gray out the conflicting options.
3. Use **Add activity** to enter a duty, class, or other activity manually.
4. Select **Next** to recolor individual cards or create your own color categories. The **Dark mode** toggle works in both views.

The timetable runs from **7:00 AM to 10:00 PM** in 30-minute intervals.

### Workbook format

Use one row per class option. Include a subject name or code, the meeting day, and start and end times. The optional room, building, and notes columns add details to the card. If a class meets at the same time on multiple days, list those days in the same cell, such as `Mon, Wed`.

| Subject Name | Subject Code | Day | Start Time | End Time | Room |
| --- | --- | --- | --- | --- | --- |
| Web Development | CS 201 | Mon, Wed | 8:00 AM | 10:00 AM | Lab 204 |

## Download or reopen a schedule

| Format | What it includes |
| --- | --- |
| **CSV** | A reusable schedule file. Upload it through **Import classes** to restore your selected activities and custom colors. Existing conflicts still apply. |
| **Excel** | An editable `.xlsx` timetable, activity details, and a 1920 × 1080 preview. |
| **PDF** | A high-resolution landscape timetable in 16:9 format. |
| **PNG** | A 1920 × 1080 image of the timetable. |

## Deploy to Vercel

Import this repository and choose **Other** as the Framework Preset. Use the folder containing `index.html` as the Root Directory. Enable the Build Command override, leave the command blank, and keep the default Output Directory. [Vercel's static deployment guide](https://vercel.com/docs/builds#skipping-the-build-step)
