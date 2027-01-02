# Invoicing

This context describes the business issuing invoices and the people or organizations receiving them.

## Language

**Business**:
The organization or sole proprietorship issuing an invoice. Its name is distinct from the owner's name.
_Avoid_: Supplier, company (when the issuer might be a sole proprietor)

**Owner**:
The person who owns the business named on an invoice, not merely a contact person.
_Avoid_: Contact person, recipient

**Business Profile**:
The business's reusable identity, address, contact, tax, and payment details used on its invoices.
_Avoid_: Invoice details

**Business Profile Version**:
One saved state of the Business Profile. Each Invoice Version refers to the Business Profile Version that was current when it was created. Business Profile Versions are kept when the Business Profile is deleted.
_Avoid_: Snapshot, revision

**Invoice**:
A document from the business to a recipient listing goods or services and an amount due.
_Avoid_: Draft (when referring to an issued invoice)

**Invoice Draft**:
The business's editable working inputs for an Invoice, including incomplete or invalid values and an Invoice Position still being entered. It is distinct from the generated Invoice document.
_Avoid_: Invoice (when referring to editable working inputs)

**Invoice Language**:
The language of an Invoice's standard wording, distinct from the language used to operate the application. It is chosen each time a PDF is produced, including from the archive, and is not part of an **Invoice Version**. It does not change descriptions or other content supplied by the business.

**Invoice Position**:
A charge for a good or service on one invoice, with a description and gross amount. It is not a reusable catalogue entry.
_Avoid_: Product (when referring to a charge on an invoice)

**Invoice Version**:
One archived state of an Invoice's content: its number, date, subject, **Recipient**, VAT rate, **Invoice Positions** and totals, never the inputs of an **Invoice Draft**. Its totals stay as they were when it was created. It is identified by its version number, creation time, and content hash within the Invoice's archive record. Saving or creating the same invoice number with changed content appends a new Invoice Version; identical content adds none, whatever the **Invoice Language**.
_Avoid_: Invoice Draft (the editable working inputs), revision (when referring to the archived state)

**Issued**:
An Invoice Version is issued once a PDF has been produced from it. Saving alone does not issue it. What happens to the PDF afterwards (downloaded, shared, printed, or dismissed) does not change it.
_Avoid_: Sent (whether the recipient received it is not tracked), finalised

**Trash**:
The soft-deleted state of an archived Invoice, kept separately from the active archive and restorable until it is deleted permanently. A soft-deleted Invoice keeps its number reserved.
_Avoid_: Deletion (permanent removal), recycle bin (a different platform concept)

**Backup**:
A restorable file of the user's data, created by exporting and applied by importing. There are three kinds: **Business Profile Backup**, **Invoice Archive Backup** and **Full Backup**.
_Avoid_: Export (as a noun), data download

**Business Profile Backup**:
A **Backup** of the current **Business Profile** only, without its **Business Profile Versions**.

**Invoice Archive Backup**:
A **Backup** of every archived **Invoice**, including those in the **Trash**, with all their **Invoice Versions** and the **Business Profile Versions** they refer to. Importing it never replaces or changes a local **Invoice**: an imported Invoice whose number already exists locally is skipped.

**Full Backup**:
A **Backup** combining a **Business Profile Backup**, an **Invoice Archive Backup**, all **Business Profile Versions** and the preferences: everything a reset deletes except the **Invoice Draft**. Importing it merges each part; it never replaces local data as a whole.
_Avoid_: Data export, takeout

**Recipient**:
The person or organization to whom an invoice is addressed.
_Avoid_: Business (when referring to the issuer)

**VAT ID (USt-IdNr.)**:
A business's VAT registration identifier, distinct from its tax number and an individual's personal tax ID.
_Avoid_: Personal Steuer-ID

**Tax Number (Steuernummer)**:
The number issued by a tax office to identify the business for tax purposes, distinct from its VAT ID.
_Avoid_: Personal Steuer-ID, VAT ID

**Landing Page**:
The public page that introduces regningen to people deciding whether to use it. It knows nothing about the visitor's data and shows everyone the same content.
_Avoid_: Introduction, home

**Application**:
The pages where the **Owner** works with their own data: the Invoice, Invoices and settings pages, including licenses. Everything except the **Landing Page**.
_Avoid_: App shell, product
