# VITALS

**Versatile Informatics and Triage-Accelerated Lifesaving System**, a patient information system for a medium-sized multispecialty health institute (20 to 100 staff). Next.js, PostgreSQL and Prisma.

> **Clinical safety notice:** The workflows, access control and audit trail work, but the system has not been clinically validated, security tested or approved for real use. Do not enter real patient information until the readiness gates below are met.

## Run locally

You need Node.js 20.12+ and PostgreSQL 15+ installed.

1. `npm install`
2. `npm run setup` (creates `.env` with random secrets, a private database in `.pgdata` on port 5433, the tables and fictional demo data)
3. `npm run dev`, then open http://localhost:3000

To use your own PostgreSQL server, set `LOCAL_PG="0"` and `DATABASE_URL` in `.env`, then run `npm run setup` again.

### Demo accounts

All use the password in `SEED_PASSWORD` (default `Demo-Pass-2026`) and end in `@vitals.example`.

| Sign in as | Role |
|---|---|
| admin | System administrator |
| manager | Institute administrator |
| reception | Reception |
| physician, cardio, pedia | Physician (General Medicine, Cardiology, Pediatrics) |
| nurse | Nurse |
| lab, lab2 | Laboratory staff (results need a second person to verify) |
| radiology, radiology2 | Radiology staff |
| pharmacy | Pharmacist |
| cashier | Cashier |
| records | Records officer |
| auditor | Auditor |

Before anyone else can reach the app, disable these accounts or change their passwords.

### Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the database and the development server |
| `npm run build`, `npm start` | Production build and server |
| `npm test` | Build the app and test it against a throwaway `_test` database |
| `npm run mllp` | Receive laboratory results over TCP |
| `npm run typecheck` | Check types |
| `npm run db:start`, `npm run db:stop` | Start or stop the local database |
| `npm run db:seed` | Sync roles and permissions from `lib/roles.mjs` |

The servers listen on localhost only. `.env`, `.pgdata` (all records) and `storage` (uploaded documents) are not in version control: back them up together.

## What the system enforces

- Every API request checks the session and the role's permissions in the database. The menu only hides what a role cannot use.
- Passwords are hashed with scrypt. Five failures lock an account for 15 minutes. Sessions end after 60 idle minutes or 12 hours.
- Signed notes cannot be edited, and corrections are dated addenda. A database trigger enforces this.
- Results are released only after a second person verifies them.
- The allergy check compares medicine names only. It does not catch related medicines, interactions or dosing errors.
- Consultations, tests and dispensed medicines create charges automatically, and each charge can be invoiced once.
- Chart access is limited to the care team (see Modules).
- Changes, chart views, downloads, exports, sign-ins and refused requests go to an append-only audit log.

## Roles

Defined in `lib/roles.mjs`. Run `npm run db:seed` after changing it.

## Modules

- **Schedules.** Weekly hours and leave for each provider. Staff and online bookings must fit inside them. A provider with no hours set can be booked by staff at any time, but not online. Adding leave reports the affected appointments and does not cancel them.
- **Partial dispensing.** Each hand-out is recorded, charged and taken from stock separately. The pharmacist can close the rest with a reason.
- **Refunds.** The cashier requests, an institute administrator decides. A refund returns money and does not reopen the balance.
- **Claims.** Payers, patient coverage, and claims from draft to paid. A paid claim posts a payment to the invoice. VITALS tracks claims but does not send them: file them through the payer's or PhilHealth's own system.
- **Notifications.** The bell shows staff messages. Patients see theirs in the portal, and also get email or SMS if they agreed and a gateway is configured. Reminders go out the day before a confirmed appointment.
- **Patient portal** at `/portal/login`. The front desk issues a 72-hour activation code from the patient's Portal tab. Patients see appointments, medicines, visits, bills and the results their physician shared, and can request appointments.
- **Care teams.** Physicians and nurses can open a chart only if they are on the care team, treated the patient, have an appointment with them in the last 30 days or upcoming, or the patient is checked in today (nurses: any department; physicians: their department's unassigned queue). Emergency access lasts 8 hours, needs a reason and alerts the auditors.

### Connecting other systems

A system administrator creates a key for each system under **Interfaces**. Settings are in `.env.example`; restart after changing `.env`.

| Connection | How |
|---|---|
| FHIR R4, read-only | `GET /api/fhir/{resource}` with `Authorization: Bearer <key>`. Patient, AllergyIntolerance, Appointment, Encounter, Observation, DiagnosticReport, MedicationRequest, ServiceRequest. `/api/fhir/metadata` lists the search parameters. `ServiceRequest?status=active&category=imaging` is the worklist. |
| Laboratory analysers | HL7 v2 ORU^R01 to `POST /api/interfaces/hl7`, or over TCP (MLLP) with `npm run mllp`. The patient number (PID-3) and accession number (OBR-2 or OBR-3) must both match. Results wait for a person to verify them. |
| PACS | "Find images" searches DICOMweb by accession number and links the study if the patient ID matches. |
| Email and SMS | VITALS POSTs signed JSON to your gateway, with retries. Deduplicate on `id`: a message can arrive twice after a crash. |

MLLP and the local servers are not encrypted. Keep them on localhost or a private network, and put HTTPS in front of anything else.

## Not included yet

Multi-factor or single sign-on, electronic claim submission to PhilHealth or HMOs, online payment, writing data through FHIR, analysers that speak only ASTM or serial, encryption at rest, automated backups and BIR-registered receipts.

## Security and privacy targets for production

- Philippine Data Privacy Act of 2012 (RA 10173), its IRR and applicable NPC issuances: establish lawful basis, transparency, purpose limitation, proportionality, retention schedule, data-subject processes and breach response with the institute's DPO/legal counsel.
- MFA for privileged and clinical accounts; OIDC/OAuth2; short-lived sessions; secure, HttpOnly, SameSite cookies; password hashing with Argon2id if local credentials are used.
- Enforce authorization on every server/API request. UI hiding is not authorization. Combine role permissions with department, assigned-care-team and patient-context checks.
- TLS 1.2+ in transit; encryption at rest and managed key rotation; encrypt object storage; do not place medical documents in public buckets.
- Immutable, append-only audit trail for read, create, update, export, print, sign, dispense and payment actions. Include actor, patient/resource, timestamp, purpose/context, outcome and source device/IP where appropriate.
- No silent edits to signed clinical records. Amendments must preserve original content, author, timestamp and reason.
- Rate limiting, CSRF protection where applicable, input validation, output encoding, parameterized queries, secure headers, dependency scanning, SAST/DAST and independent VAPT.
- Backups encrypted and isolated; define RPO/RTO; regularly test restoration and disaster recovery.
- Privacy impact assessment, data inventory, data sharing agreements, processor contracts, incident response plan and staff training before go-live.
- Avoid real patient data in development, demos, logs, analytics, support tickets or test fixtures. Use synthetic data.

## Production readiness gates

1. Clinical governance approves forms, terminology, order sets and sign-off policy.
2. DPO and legal counsel approve privacy notice, lawful basis, retention, sharing and patient rights workflows.
3. Threat model, privacy impact assessment, VAPT and remediation sign-off completed.
4. Role/permission matrix and negative authorization tests approved by department owners.
5. Clinical safety testing covers patient identity, allergy warnings, medication dose/route/frequency, critical results and downtime procedures.
6. Interface testing with laboratory equipment, imaging/PACS, pharmacy, payment and PhilHealth systems is completed where applicable.
7. Data migration reconciliation, backup restore test, disaster recovery exercise and user acceptance testing are signed off.
8. Pilot in one department; monitor incidents and usability; then phased rollout.
