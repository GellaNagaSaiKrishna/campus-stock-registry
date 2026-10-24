# Weekly Project Progress Report — Week 4

**Project:** Campus Infrastructure Management System (IMS) — Stock Registry & Alert Subsystem  
**Group:** Project Group 27 (Module 28)  
**Primary Investigator (PI):** Sushobhan Sen (`sushobhan.sen@iitgn.ac.in`)  
**Point of Contact (PoC):** Hemant Yadav (`hemant.yadav@iitgn.ac.in`)  
**Date of Report:** October 16, 2026

---

## Task Status:

### Completed Tasks:

1. updated schema.sql to distinguish assets and consumables and wrote scripts to migrate from previous schema to new schema.
2. documented and implemented API endpoints.
3. Shared API endpoints and JSON Schema with SuperApp team.
4. Included Search Bar Functionality
5. Significantly overhauled the UI (eg. made separate tabs for assets and consumables, etc.)
6. Met PI for review and clarifying requirements.
7. Redid the RBAC logic
8. Added a dummy user system
9. Added hierarchy in permission and departments

### Upcoming Tasks:
Please refer to the POC Meeting section.

## Problems:

1. The earlier version of the project did not distinguish between assets and consumables. This was a significant change. We had to add API endpoints, change our MySQL database schema, and significantly transform the UI.
2. The RBAC logic had to be redone, and was a major undertaking. 
3. One of the challenges was clarifying the requirements. Several features shipped by us are not required by the PI. 

## Time Tracking:

Anvit Aggarwal - Updated API endpoints and SQL Schema to fit asset-consumables semantics, Shared API endpoints with SuperApp team, and Met PI (4-5 hours) <br>
Divyansh Sharma - Headed UI review and overhaul, redid RBAC logic, implemented dummy user system (3-4 hours) <br>
Eshaan Ashish Jaiswal - UI testing, Report Writing (1 hr) <br>
Gella Naga Sai Krishna - UI testing, Report Writing (1 hr)

## POC Meeting

We met our POC, Dr. Sushobhan Sen today (16th October, 2026). The following points were brought to light on discussion - 

1. We need to strip many parts from the application. We must assume any user directed to our module has the permission to do whatever they please. There needs to be no authorisation from our module's end.
2. This means we must remove the RBAC system, departments, permissions etc.
3. The "Notes" that a user adds on changing stock need to be mutable.
4. The dashboard currently has redundant information. The dashboard must be able to directly edit stock, instead of redirecting the user to the stock registry.
5. There must be an Audit Log, which will store information of everything that happens in the module. This is for security and tracking reasons.
6. Deleting stock mustn't remove it completely from the database. Instead, move it to a Recycle Bin, from where it gets deleted after 30 days.
7. In addition to all notes and audit log, there has to be a separate section for a notes log, almost like a chat app. This is where anyone can write what they feel like other people should know. So if someone is leaving the institute, they can put in what the next person should know about in that notes log.

## Build date - 16th October 2026

## Test Results

We comprehensively tested our UI.
For each request, we verified if the result visible to the user was as expected and intuitive. This way we found several bugs.

Note: We did not write any test files this week.

## Defects

These are all before meeting the POC

1. Permissions and departments were not linked. if I was to add a new department, then that was not reflected in permissions.
2. Add stock button was broken again. Adding records did no show up in the table.
3. Search functionality couldn't find individuals registered with the system.

Please keep in mind all of these became obsolete after the meeting with the PI.
