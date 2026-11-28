// tests/templates/sizes.js — three made-up resumes for the template tests (resume full fix): SHORT (a first-year student
// with little to say), NORMAL (the fresher SAMPLE from sample.js) and FULL (a strong, full one-page experienced resume,
// grouped skills and every section). Clearly sample data: "Example", example.com, Sample University / Company.
const { FRESHER_SAMPLE } = require("./sample");

const SHORT = {
  personalInfo: { firstName: "Ali", lastName: "Example", email: "ali.example@example.com", phone: "+92 300 0000001", city: "Multan" },
  professionalSummary: { summary: "First-year BBA student looking for a part-time role." },
  education: [{ institution: "Sample University", degree: "BBA", startDate: "2025-09-15T00:00:00.000Z", current: true }],
  skills: [{ name: "Excel" }, { name: "Teamwork" }],
  settings: { track: "fresher" },
};

const FULL = {
  personalInfo: { firstName: "Zara", lastName: "Example", title: "Backend Engineer", email: "zara.example@example.com", phone: "+92 321 0000002", city: "Lahore", linkedin: "linkedin.com/in/zara-example", github: "github.com/zara-example" },
  professionalSummary: { summary: "Backend engineer with two years building payment and search services in Node.js and PostgreSQL at Sample Company. Looking for a senior backend engineer role on reliable, well-tested APIs used by thousands of merchants." },
  targetJob: { jobTitle: "Senior backend engineer" },
  workExperience: [
    { company: "Sample Company", position: "Backend Engineer", location: "Lahore", startDate: "2024-07-15T00:00:00.000Z", current: true, achievements: [
      "Built the refunds service used by 40 merchants, cutting refund time from 3 days to 4 hours",
      "Cut checkout errors by a third by adding retries and idempotency keys to the payment API",
      "Led the move of 12 services to Docker, halving deploy time"] },
    { company: "Sample Labs", position: "Software Intern", location: "Lahore", startDate: "2023-06-15T00:00:00.000Z", endDate: "2023-08-15T00:00:00.000Z", achievements: [
      "Wrote the search indexer for 50,000 product listings",
      "Added tests that raised coverage of the billing module from 40% to 85%"] },
  ],
  education: [{ institution: "Sample University", degree: "BS", fieldOfStudy: "Computer Science", startDate: "2019-09-15T00:00:00.000Z", endDate: "2023-06-15T00:00:00.000Z", grade: "3.6/4", description: "- Dean's list in 4 semesters\n- Final-year project on fraud detection, graded A" }],
  projects: [
    { name: "Budget Bot", technologies: ["Node.js", "PostgreSQL"], description: "A chat bot that tracks monthly spending; used by 300 students in its first semester." },
    { name: "Campus Ride", technologies: ["React Native", "Firebase"], description: "A ride-sharing app for students going the same way; built the matching screen and the login." },
  ],
  skills: [
    { name: "Node.js", group: "technical" }, { name: "PostgreSQL", group: "technical" }, { name: "Redis", group: "technical" }, { name: "REST APIs", group: "technical" },
    { name: "Docker", group: "tools" }, { name: "AWS", group: "tools" }, { name: "Git", group: "tools" },
    { name: "Mentoring", group: "soft" }, { name: "Presenting", group: "soft" },
  ],
  certifications: [{ name: "AWS Cloud Practitioner", organization: "Amazon", issueDate: "2024-01-15T00:00:00.000Z" }],
  awards: [{ title: "Hackathon winner", issuer: "Sample Tech Week", date: "2022-11-15T00:00:00.000Z" }],
  languages: [{ name: "English", proficiency: "Fluent" }, { name: "Urdu", proficiency: "Native" }],
  settings: { track: "experienced" },
};

module.exports = { SHORT, NORMAL: FRESHER_SAMPLE, FULL };
