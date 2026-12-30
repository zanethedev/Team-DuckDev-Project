
import { db } from "./firebase.js";
import {
    collection,
    query,
    where,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

let unsubscribeMonthly = null;
let unsubscribeSemester = null;

// Check whether the teacher has logged in
if (localStorage.getItem("teacherLoggedIn") !== "true") {
    window.location.replace("teacher.html");
} else {
    document.addEventListener("DOMContentLoaded", () => {

        const summaryMonth = document.getElementById("summaryMonth");

        // Use the local date rather than UTC
        const today = new Date();

        summaryMonth.value =
            `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

        // Update monthly summary when the selected month changes
        summaryMonth.addEventListener("change", updateMonthlySummary);

        updateMonthlySummary();
        updateSemesterSummary();

    });
}


// Convert times such as "03:27 a.m." or "01:38 p.m."
// into minutes since midnight
function convertToMinutes(timeString) {

    if (typeof timeString !== "string") {
        return null;
    }

    const normalized = timeString
        .trim()
        .toUpperCase()
        .replace(/\./g, "");

    const match = normalized.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);

    if (!match) {
        return null;
    }

    let hours = Number(match[1]);
    const minutes = Number(match[2]);
    const period = match[3];

    if (hours < 1 || hours > 12 || minutes < 0 || minutes > 59) {
        return null;
    }

    if (period === "PM" && hours !== 12) hours += 12;
    if (period === "AM" && hours === 12) hours = 0;

    return hours * 60 + minutes;
}


// Calculate the duration of a completed visit
function calculateMinutesOut(record) {

    if (
        !record.signInTime ||
        record.signInTime === "—"
    ) {
        return null;
    }

    const signOut = convertToMinutes(record.signOutTime);
    const signIn = convertToMinutes(record.signInTime);

    if (signOut === null || signIn === null) {
        return null;
    }

    const difference = signIn - signOut;

    if (difference < 0) {
        return null;
    }

    return difference;
}


// Format minutes into hours and minutes
function formatTotalTime(minutes) {

    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;

    if (hours === 0) {
        return `${remainingMinutes} min`;
    }

    return `${hours} hr ${remainingMinutes} min`;
}


// Group completed visits by student number
function generateStudentSummary(records) {

    const students = {};

    records.forEach(record => {

        const number = record.studentNumber;

        // Skip records without a student number
        if (!number) {
            return;
        }

        const minutes = calculateMinutesOut(record);

        // Only count completed visits with valid times
        if (minutes === null) {
            return;
        }

        if (!students[number]) {
            students[number] = {
                name: record.studentName,
                visits: 0,
                totalMinutes: 0
            };
        }

        students[number].visits++;
        students[number].totalMinutes += minutes;

    });

    return Object.values(students).sort(
        (a, b) => b.totalMinutes - a.totalMinutes
    );
}


// Display the summary table
function displayStudentSummary(records, tableId, statusId) {

    const tableBody = document.getElementById(tableId);
    const status = document.getElementById(statusId);

    tableBody.innerHTML = "";

    const students = generateStudentSummary(records);

    if (students.length === 0) {
        status.textContent = "No completed visits during this period.";
        return;
    }

    status.textContent = "";

    students.forEach(student => {

        const row = document.createElement("tr");

        const nameCell = document.createElement("td");
        nameCell.textContent = student.name;

        const visitsCell = document.createElement("td");
        visitsCell.textContent = student.visits;

        const timeCell = document.createElement("td");
        timeCell.textContent = formatTotalTime(student.totalMinutes);

        row.appendChild(nameCell);
        row.appendChild(visitsCell);
        row.appendChild(timeCell);

        tableBody.appendChild(row);

    });
}


// Listen to Firebase records within a date range
function loadSummary(startDate, endDate, tableId, statusId) {

    const recordsQuery = query(
        collection(db, "hallPassRecords"),
        where("date", ">=", startDate),
        where("date", "<=", endDate)
    );

    return onSnapshot(recordsQuery, snapshot => {

        const records = snapshot.docs.map(document => ({
            id: document.id,
            ...document.data()
        }));

        displayStudentSummary(records, tableId, statusId);

    }, error => {

        console.error("Summary Firebase error:", error);

        document.getElementById(statusId).textContent =
            "Unable to load summary: " + error.message;

    });
}


// Update monthly summary
function updateMonthlySummary() {

    if (unsubscribeMonthly) {
        unsubscribeMonthly();
    }

    const selectedMonth =
        document.getElementById("summaryMonth").value;

    if (!selectedMonth) return;

    const [year, month] = selectedMonth.split("-").map(Number);

    const startDate =
        `${year}-${String(month).padStart(2, "0")}-01`;

    const lastDay = new Date(year, month, 0).getDate();

    const endDate =
        `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

    unsubscribeMonthly = loadSummary(
        startDate,
        endDate,
        "monthlySummaryTable",
        "monthlySummaryStatus"
    );
}


// Determine the current semester
function getCurrentSemester() {

    const today = new Date();

    const year = today.getFullYear();
    const month = today.getMonth() + 1;
    const day = today.getDate();

    // Semester 1: September 1 - February 4
    if (month >= 9) {

        return {
            name: "Semester 1",
            start: `${year}-09-01`,
            end: `${year + 1}-02-04`
        };

    }

    if (month <= 1 || (month === 2 && day <= 4)) {

        return {
            name: "Semester 1",
            start: `${year - 1}-09-01`,
            end: `${year}-02-04`
        };

    }

    // Semester 2: February 5 - June 30
    if (month >= 2 && month <= 6) {

        return {
            name: "Semester 2",
            start: `${year}-02-05`,
            end: `${year}-06-30`
        };

    }

    // July and August: Summer break
    return null;
}


// Update semester summary
function updateSemesterSummary() {

    if (unsubscribeSemester) {
        unsubscribeSemester();
    }

    const semester = getCurrentSemester();

    const title = document.getElementById("semesterTitle");
    const table = document.getElementById("semesterSummaryTable");
    const status = document.getElementById("semesterSummaryStatus");

    if (!semester) {

        title.textContent = "No active semester (Summer Break).";
        table.innerHTML = "";

        status.textContent =
            "Semester summaries are available during the school year.";

        return;
    }

    title.textContent =
        `${semester.name}: ${semester.start} to ${semester.end}`;

    unsubscribeSemester = loadSummary(
        semester.start,
        semester.end,
        "semesterSummaryTable",
        "semesterSummaryStatus"
    );
}
