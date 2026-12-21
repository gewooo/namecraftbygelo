const { useEffect, useRef, useState } = React;

const defaultTrainingExamples = [
  ["dela Cruz, Maria Clara S.", "dela Cruz", "Maria Clara", "S."],
  ["Roxas, Juan Carlos R.", "Roxas", "Juan Carlos", "R."],
  ["delos Santos, Mark Anthony D.", "delos Santos", "Mark Anthony", "D."],
  ["San Jose, Angela Mae V.", "San Jose", "Angela Mae", "V."],
  ["de Castro Jr., Jhoanna Marie E.", "de Castro Jr.", "Jhoanna Marie", "E."],
];

const mockupTrainingExamples = [
  ["SANTOS, LIA MARIE", "SANTOS", "LIA MARIE", ""],
  ["REYES, MARCO LUIS", "REYES", "MARCO", "LUIS"],
  ["DELA CRUZ, ANA JOY", "DELA CRUZ", "ANA JOY", ""],
];

const assumedHeaders = [
  "Company / Deployment",
  "Payor First Name",
  "Payor Middle Name",
  "Payor Last Name",
  "Payor Suffix",
  "Member First Name",
  "Member Middle Name",
  "Member Last Name",
  "Member Suffix",
  "Birth Date",
  "Sex",
  "Civil Status",
  "Contact Number",
  "Relation To Payor",
  "Occupation",
  "Employee Number",
  "Email Address",
  "Premium",
  "AGENT",
];

const compoundPrefixes = [
  "de la",
  "dela",
  "de los",
  "delos",
  "del",
  "de",
  "san",
  "santa",
  "van",
  "von",
];
const suffixes = ["jr", "jr.", "sr", "sr.", "i", "ii", "iii", "iv", "v"];

function clean(value) {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

function uppercaseValue(value) {
  return clean(value).toUpperCase();
}

function dateInputValue(value) {
  return birthDateValue(value);
}

function analyticsEventsValue() {
  try {
    const events = JSON.parse(localStorage.getItem("analytics-events") || "[]");
    return Array.isArray(events) ? events : [];
  } catch {
    return [];
  }
}

function analyticsIds() {
  let visitorId = localStorage.getItem("analytics-visitor-id");
  if (!visitorId) {
    visitorId = crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem("analytics-visitor-id", visitorId);
  }
  let sessionId = sessionStorage.getItem("analytics-session-id");
  if (!sessionId) {
    sessionId = crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    sessionStorage.setItem("analytics-session-id", sessionId);
  }
  return { visitorId, sessionId };
}

async function recordAnalyticsEvent(eventType, metadata = {}) {
  if (localStorage.getItem("namecraft-consent") !== "accepted") return null;
  const { visitorId, sessionId } = analyticsIds();
  const event = {
    id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    event_type: eventType,
    visitor_id: visitorId,
    session_id: sessionId,
    page_path: window.location.pathname,
    metadata,
    event_at: new Date().toISOString(),
  };
  const events = analyticsEventsValue();
  const nextEvents = [event, ...events].slice(0, 1000);
  localStorage.setItem("analytics-events", JSON.stringify(nextEvents));

  const supabaseUrl = document.querySelector('meta[name="supabase-url"]')?.content?.trim();
  const supabaseKey = document.querySelector('meta[name="supabase-anon-key"]')?.content?.trim();
  if (supabaseUrl && supabaseKey) {
    try {
      await fetch(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/analytics_events`, {
        method: "POST",
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: JSON.stringify({
          event_type: event.event_type,
          visitor_id: event.visitor_id,
          session_id: event.session_id,
          page_path: event.page_path,
          metadata: event.metadata,
          event_at: event.event_at,
        }),
      });
    } catch {
      // Local analytics remain available if Supabase is temporarily unreachable.
    }
  }
  return event;
}

function birthDateValue(value) {
  const text = clean(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const match = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (!match) return "";
  return `${match[3]}-${match[1].padStart(2, "0")}-${match[2].padStart(2, "0")}`;
}

function headerKey(value) {
  return clean(value)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function datasetTypeLabel(result) {
  const headers = (result?.headers || []).map(headerKey);
  const hasPayor = headers.some((header) => header.startsWith("payor"));
  const hasMember = headers.some((header) => header.startsWith("member"));
  const hasFullName = headers.some((header) =>
    ["fullname", "name", "employeename"].includes(header),
  );
  const hasFirstAndLast =
    headers.some((header) => header.endsWith("firstname")) &&
    headers.some((header) => header.endsWith("lastname"));

  if ((hasPayor && hasMember) || (!hasFullName && !hasFirstAndLast)) {
    return "Mixed Data";
  }
  return "Name Data";
}

function nameKey(value) {
  return clean(value).toLowerCase().replace(/[.,]/g, "").replace(/\s+/g, " ");
}

function nameTokens(value) {
  return clean(value).replace(/,/g, " ").split(" ").filter(Boolean);
}

function preserveNameTokens(source, parts) {
  const available = new Map();
  for (const token of nameTokens(source)) {
    const key = nameKey(token);
    available.set(key, (available.get(key) || 0) + 1);
  }
  for (const part of parts) {
    for (const token of nameTokens(part)) {
      const key = nameKey(token);
      const remaining = available.get(key) || 0;
      if (remaining > 0) available.set(key, remaining - 1);
    }
  }
  const missing = [];
  for (const token of nameTokens(source)) {
    const key = nameKey(token);
    const remaining = available.get(key) || 0;
    if (remaining > 0) {
      missing.push(token);
      available.set(key, remaining - 1);
    }
  }
  return missing;
}

function formatNameParts(last, first, middle, suffix) {
  return (
    [last, first].filter(Boolean).join(", ") +
    (middle ? ` ${middle}` : "") +
    (suffix ? ` ${suffix}` : "")
  );
}

function membershipFeeValue(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : "";
  const text = clean(value);
  if (!text) return "";
  const normalized = text.replace(/[₱$,\s]/g, "");
  const numeric = Number(normalized);
  return Number.isFinite(numeric) ? numeric : text;
}

function findColumn(headers, candidates) {
  const keys = headers.map(headerKey);
  for (const candidate of candidates) {
    const index = keys.indexOf(headerKey(candidate));
    if (index >= 0) return headers[index];
  }
  return null;
}

function splitSuffix(value) {
  const words = clean(value).split(" ").filter(Boolean);
  const suffixIndex = words.findIndex((word) =>
    suffixes.includes(word.toLowerCase()),
  );
  if (suffixIndex < 0) return { value: clean(value), suffix: "" };
  const suffix = words[suffixIndex].replace(/\.$/, "").toUpperCase() + ".";
  return {
    value: words.filter((_, index) => index !== suffixIndex).join(" "),
    suffix,
  };
}

function parseFullName(value) {
  const original = clean(value);
  if (!original) return { first: "", middle: "", last: "", original: "" };

  let last = "";
  let given = original;
  if (original.includes(",")) {
    const parts = original.split(",");
    last = clean(parts.shift());
    given = clean(parts.join(","));
  } else {
    const words = original.split(" ");
    last = words.pop() || "";
    given = words.join(" ");
  }

  const firstWithoutSuffix = splitSuffix(given);
  given = firstWithoutSuffix.value;
  const lastWithoutSuffix = splitSuffix(last);
  last = lastWithoutSuffix.value;
  const suffix = firstWithoutSuffix.suffix || lastWithoutSuffix.suffix;

  const givenParts = given.split(" ").filter(Boolean);
  const middle =
    givenParts.length > 1 && /^[A-Za-z]\.?$/.test(givenParts.at(-1))
      ? givenParts.pop()
      : "";
  return { first: givenParts.join(" "), middle, last, suffix, original };
}

function splitGivenName(given, trainingData) {
  const value = clean(given);
  const normalized = nameKey(value);
  const learnedFirstNames = trainingData
    .map((item) => clean(item.first_name))
    .filter(Boolean)
    .sort((left, right) => right.length - left.length);
  const learnedMatch = learnedFirstNames.find((first) => {
    const firstKey = nameKey(first);
    return normalized === firstKey || normalized.startsWith(`${firstKey} `);
  });

  if (learnedMatch) {
    const remainder = value.slice(learnedMatch.length).trim();
    return { first: learnedMatch, middle: remainder };
  }

  const parts = value.split(" ").filter(Boolean);
  if (parts.length > 1) {
    return { first: parts.slice(0, -1).join(" "), middle: parts.at(-1) };
  }
  return { first: value, middle: "" };
}

function formatRow(row, headers, trainingData) {
  const payorNameColumn = findColumn(headers, [
    "Payor Name",
    "Payor Full Name",
  ]);
  const firstColumn = findColumn(headers, [
    "First Name",
    "Member First Name",
    "Payor First Name",
    "firstname",
  ]);
  const middleColumn = findColumn(headers, [
    "Middle Name",
    "Member Middle Name",
    "Payor Middle Name",
    "middlename",
  ]);
  const lastColumn = findColumn(headers, [
    "Last Name",
    "Member Last Name",
    "Payor Last Name",
    "lastname",
  ]);
  const fullColumn =
    payorNameColumn ||
    findColumn(headers, [
      "Full Name",
      "Full name seen in document",
      "Name",
      "Employee Name",
    ]);

  let first = firstColumn ? clean(row[firstColumn]) : "";
  let middle = middleColumn ? clean(row[middleColumn]) : "";
  let last = lastColumn ? clean(row[lastColumn]) : "";
  let suffix = clean(
    row[findColumn(headers, ["Suffix", "Payor Suffix", "Member Suffix"])],
  );
  const membershipFeeColumn = findColumn(headers, [
    "Premium",
    "Membership Fee",
    "Membership Fee (₱)",
  ]);
  const membershipFee = membershipFeeValue(
    membershipFeeColumn ? row[membershipFeeColumn] : "",
  );
  const source = fullColumn
    ? clean(row[fullColumn])
    : [last, first, middle].filter(Boolean).join(", ");
  const learned = trainingData.find(
    (item) => nameKey(item.payor_name || item.full_name) === nameKey(source),
  );
  const parsedSource = fullColumn ? parseFullName(source) : null;

  if (learned) {
    first = clean(learned.first_name);
    middle = clean(learned.middle_name);
    last = clean(learned.last_name);
    suffix = suffix || parsedSource.suffix;
  } else if ((!first || !last) && fullColumn) {
    const given = splitGivenName(parsedSource.first, trainingData);
    first = first || given.first;
    middle = middle || given.middle || parsedSource.middle;
    last = last || parsedSource.last;
    suffix = suffix || parsedSource.suffix;
  }

  const normalizedFirst = splitSuffix(first);
  first = normalizedFirst.value;
  suffix = suffix || normalizedFirst.suffix;
  if (fullColumn) {
    const missing = preserveNameTokens(source, [last, first, middle, suffix]);
    if (missing.length) middle = [middle, ...missing].filter(Boolean).join(" ");
  }
  const formatted = formatNameParts(last, first, middle, suffix);
  const birthDateColumn = findColumn(headers, [
    "Birth Date",
    "Birthday",
    "Date of Birth",
  ]);
  const birthDate = birthDateColumn ? clean(row[birthDateColumn]) : "";
  return {
    source,
    first,
    middle,
    last,
    suffix,
    birthDate,
    membershipFee,
    formatted,
  };
}

function readWorkbook(file, trainingData, onComplete, onError) {
  const reader = new FileReader();
  reader.onload = (event) => {
    try {
      const workbook = XLSX.read(event.target.result, {
        type: "array",
        cellDates: true,
      });
      const sheetName =
        workbook.SheetNames.find((name) => !/guide|read me/i.test(name)) ||
        workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      const matrix = XLSX.utils
        .sheet_to_json(sheet, { header: 1, defval: "", raw: false })
        .filter((row) => row.some((value) => clean(value)));
      if (!matrix.length)
        throw new Error("The selected sheet does not contain any data rows.");
      const firstRow = matrix[0].map(clean);
      const hasHeaders = Boolean(
        findColumn(firstRow, [
          "Payor Name",
          "Payor First Name",
          "Member First Name",
          "Full Name",
          "Company / Deployment",
          "Premium",
          "Membership Fee",
          "AGENT",
        ]),
      );
      const headers = hasHeaders ? firstRow : assumedHeaders;
      const dataRows = hasHeaders ? matrix.slice(1) : matrix;
      const rows = dataRows.map((values) =>
        headers.reduce((row, header, index) => {
          row[header] = values[index] ?? "";
          return row;
        }, {}),
      );
      if (!rows.length)
        throw new Error("The selected sheet does not contain any data rows.");
      const formatted = rows.map((row, index) => ({
        id: index + 1,
        ...formatRow(row, headers, trainingData),
        raw: row,
      }));
      onComplete({
        file,
        sheetName,
        headers,
        rows: formatted,
        originalRows: formatted,
      });
    } catch (error) {
      onError(error.message || "Unable to read this workbook.");
    }
  };
  reader.onerror = () => onError("Unable to read the selected file.");
  reader.readAsArrayBuffer(file);
}

function downloadFileName(originalFileName) {
  const fallback = "formatted-names.xlsx";
  if (!originalFileName) return fallback;

  const extensionIndex = originalFileName.lastIndexOf(".");
  const baseName =
    extensionIndex > 0
      ? originalFileName.slice(0, extensionIndex)
      : originalFileName;
  const cleanedBaseName = baseName
    .split("-")[0]
    .replace(/\b\d+\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return `${cleanedBaseName || "formatted-names"}.xlsx`;
}

function agentForRow(index, rowCount, agents) {
  const activeAgents = agents.map((value) => clean(value).toUpperCase());
  if (!activeAgents.length) return "";
  const baseCount = Math.floor(rowCount / activeAgents.length);
  const remainder = rowCount % activeAgents.length;
  let start = 0;
  for (let agentIndex = 0; agentIndex < activeAgents.length; agentIndex += 1) {
    const count = baseCount + (agentIndex < remainder ? 1 : 0);
    if (index >= start && index < start + count) return activeAgents[agentIndex];
    start += count;
  }
  return "";
}

async function downloadWorkbook(
  rows,
  originalFileName,
  companyDeployment,
  agents,
  templateBytes,
) {
  if (!templateBytes) {
    throw new Error("The 2026 listing template is not available.");
  }
  if (!rows.length) {
    throw new Error("There are no rows to export.");
  }

  const output = rows.map((row, rowIndex) => {
    const source = row.raw || {};
    const value = (...names) => {
      const column = findColumn(Object.keys(source), names);
      return column ? source[column] : "";
    };
    return {
      "Company / Deployment":
        clean(companyDeployment) ||
        value("Company / Deployment", "Company", "Deployment"),
      "Payor First Name": row.first,
      "Payor Middle Name": row.middle,
      "Payor Last Name": row.last,
      "Payor Suffix": row.suffix,
      "Member First Name": "",
      "Member Middle Name": "",
      "Member Last Name": "",
      "Member Suffix": "",
      "Birth Date":
        birthDateValue(row.birthDate) ||
        birthDateValue(value("Birth Date", "Birthday", "Date of Birth")),
      Sex: value("Sex"),
      "Civil Status": value("Civil Status"),
      "Contact Number": value("Contact Number", "Contact", "Phone", "Mobile"),
      "Relation To Payor": value("Relation To Payor", "Relationship"),
      Occupation: value("Occupation"),
      "Employee Number": value("Employee Number", "Employee No."),
      "Email Address": value("Email Address", "Email"),
      Premium: membershipFeeValue(
        value("Premium", "Membership Fee", "Membership Fee (₱)"),
      ),
      AGENT: agentForRow(
        rowIndex,
        rows.length,
        agents.length ? agents : [value("AGENT", "Agent")],
      ) || value("AGENT", "Agent"),
    };
  });
  output.forEach((record, rowIndex) => {
    record["Member First Name"] = uppercaseValue(rows[rowIndex].first);
    record["Member Middle Name"] = uppercaseValue(rows[rowIndex].middle);
    record["Member Last Name"] = uppercaseValue(rows[rowIndex].last);
    record["Member Suffix"] = uppercaseValue(rows[rowIndex].suffix);
  });

  const zip = await JSZip.loadAsync(templateBytes);
  const parseXml = (xml, description) => {
    const document = new DOMParser().parseFromString(xml, "application/xml");
    if (document.getElementsByTagName("parsererror").length) {
      throw new Error(`Could not read ${description} in the listing template.`);
    }
    return document;
  };
  const workbookXml = parseXml(
    await zip.file("xl/workbook.xml").async("string"),
    "workbook settings",
  );
  const relationshipsXml = parseXml(
    await zip.file("xl/_rels/workbook.xml.rels").async("string"),
    "workbook sheet references",
  );
  const mainSheet = Array.from(
    workbookXml.getElementsByTagNameNS(
      "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "sheet",
    ),
  ).find((sheet) => sheet.getAttribute("name") === "Main Encoding");
  if (!mainSheet) {
    throw new Error('The template does not contain a "Main Encoding" sheet.');
  }
  const relationshipId = mainSheet.getAttributeNS(
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "id",
  );
  const worksheetRelationship = Array.from(
    relationshipsXml.getElementsByTagNameNS(
      "http://schemas.openxmlformats.org/package/2006/relationships",
      "Relationship",
    ),
  ).find((relationship) => relationship.getAttribute("Id") === relationshipId);
  if (!worksheetRelationship) {
    throw new Error("The template sheet reference is missing.");
  }
  const worksheetPath = worksheetRelationship
    .getAttribute("Target")
    .split("/")
    .reduce((segments, part) => {
      if (part === "..") segments.pop();
      else if (part && part !== ".") segments.push(part);
      return segments;
    }, ["xl"])
    .join("/");
  const worksheetFile = zip.file(worksheetPath);
  const sharedStringsFile = zip.file("xl/sharedStrings.xml");
  if (!worksheetFile || !sharedStringsFile) {
    throw new Error("The template is missing its worksheet data.");
  }
  const sharedStringsXml = parseXml(
    await sharedStringsFile.async("string"),
    "shared strings",
  );
  const sharedStrings = Array.from(
    sharedStringsXml.getElementsByTagNameNS(
      "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "si",
    ),
  ).map((item) => item.textContent || "");
  const worksheetXml = parseXml(
    await worksheetFile.async("string"),
    "Main Encoding sheet",
  );
  const spreadsheetNamespace =
    "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const sheetData = worksheetXml.getElementsByTagNameNS(
    spreadsheetNamespace,
    "sheetData",
  )[0];
  if (!sheetData) {
    throw new Error("The template's Main Encoding sheet has no data area.");
  }
  const cellValue = (cell) => {
    if (cell.getAttribute("t") === "s") {
      const value = cell.getElementsByTagNameNS(spreadsheetNamespace, "v")[0];
      return value ? sharedStrings[Number(value.textContent)] || "" : "";
    }
    if (cell.getAttribute("t") === "inlineStr") {
      return cell.getElementsByTagNameNS(spreadsheetNamespace, "is")[0]
        ?.textContent || "";
    }
    return (
      cell.getElementsByTagNameNS(spreadsheetNamespace, "v")[0]?.textContent ||
      ""
    );
  };
  const headerRow = Array.from(
    sheetData.getElementsByTagNameNS(spreadsheetNamespace, "row"),
  ).find((row) => row.getAttribute("r") === "1");
  const headerCells = headerRow
    ? Array.from(headerRow.getElementsByTagNameNS(spreadsheetNamespace, "c"))
    : [];
  const templateHeaders = Array.from({ length: Object.keys(output[0]).length }, (_, index) => {
    const address = `${XLSX.utils.encode_col(index)}1`;
    const cell = headerCells.find((candidate) => candidate.getAttribute("r") === address);
    return cell ? cellValue(cell) : "";
  });
  const outputHeaders = Object.keys(output[0]);
  if (
    templateHeaders.length !== outputHeaders.length ||
    templateHeaders.some((header, index) => clean(header) !== outputHeaders[index])
  ) {
    throw new Error("The template columns do not match the export data.");
  }

  const rowsByNumber = new Map(
    Array.from(sheetData.getElementsByTagNameNS(spreadsheetNamespace, "row")).map(
      (row) => [Number(row.getAttribute("r")), row],
    ),
  );
  const rowTemplate =
    rowsByNumber.get(Math.max(...rowsByNumber.keys())) ||
    rowsByNumber.get(3) ||
    rowsByNumber.get(2);
  if (!rowTemplate) {
    throw new Error("The template does not contain a formatted data row.");
  }
  const columnDefinitions = Array.from(
    worksheetXml
      .getElementsByTagNameNS(spreadsheetNamespace, "cols")[0]
      ?.getElementsByTagNameNS(spreadsheetNamespace, "col") || [],
  );
  const getOrCreateCell = (row, address) => {
    const existing = Array.from(
      row.getElementsByTagNameNS(spreadsheetNamespace, "c"),
    ).find((cell) => cell.getAttribute("r") === address);
    const column = XLSX.utils.decode_col(address.match(/^[A-Z]+/)[0]);
    const columnStyle = columnDefinitions.find(
      (definition) =>
        Number(definition.getAttribute("min")) <= column + 1 &&
        Number(definition.getAttribute("max")) >= column + 1,
    )?.getAttribute("style");
    if (existing) {
      if (columnStyle && !existing.hasAttribute("s")) {
        existing.setAttribute("s", columnStyle);
      }
      return existing;
    }

    const cell = worksheetXml.createElementNS(spreadsheetNamespace, "c");
    cell.setAttribute("r", address);
    if (columnStyle) cell.setAttribute("s", columnStyle);
    const nextCell = Array.from(
      row.getElementsByTagNameNS(spreadsheetNamespace, "c"),
    ).find(
      (candidate) =>
        XLSX.utils.decode_col(candidate.getAttribute("r").match(/^[A-Z]+/)[0]) >
        column,
    );
    row.insertBefore(cell, nextCell || null);
    return cell;
  };
  const setCellValue = (cell, value) => {
    while (cell.firstChild) cell.removeChild(cell.firstChild);
    cell.removeAttribute("t");
    if (typeof value === "number" && Number.isFinite(value)) {
      cell.setAttribute("t", "n");
      const valueNode = worksheetXml.createElementNS(
        spreadsheetNamespace,
        "v",
      );
      valueNode.textContent = String(value);
      cell.appendChild(valueNode);
    } else if (String(value ?? "") !== "") {
      const text = String(value ?? "");
      cell.setAttribute("t", "inlineStr");
      const inlineString = worksheetXml.createElementNS(
        spreadsheetNamespace,
        "is",
      );
      const textNode = worksheetXml.createElementNS(spreadsheetNamespace, "t");
      textNode.textContent = text;
      if (/^\s|\s$/.test(text)) {
        textNode.setAttributeNS(
          "http://www.w3.org/XML/1998/namespace",
          "xml:space",
          "preserve",
        );
      }
      inlineString.appendChild(textNode);
      cell.appendChild(inlineString);
    }
  };

  output.forEach((record, rowIndex) => {
    const rowNumber = rowIndex + 2;
    let row = rowsByNumber.get(rowNumber);
    if (!row) {
      row = rowTemplate.cloneNode(true);
      row.setAttribute("r", String(rowNumber));
      Array.from(row.getElementsByTagNameNS(spreadsheetNamespace, "c")).forEach(
        (cell) => {
          cell.setAttribute(
            "r",
            cell.getAttribute("r").replace(/\d+$/, String(rowNumber)),
          );
          while (cell.firstChild) cell.removeChild(cell.firstChild);
          cell.removeAttribute("t");
        },
      );
      const nextRow = Array.from(
        sheetData.getElementsByTagNameNS(spreadsheetNamespace, "row"),
      ).find((candidate) => Number(candidate.getAttribute("r")) > rowNumber);
      sheetData.insertBefore(row, nextRow || null);
      rowsByNumber.set(rowNumber, row);
    }
    outputHeaders.forEach((header, columnIndex) => {
      const address = `${XLSX.utils.encode_col(columnIndex)}${rowNumber}`;
      setCellValue(getOrCreateCell(row, address), record[header]);
    });
  });

  const dimension = worksheetXml.getElementsByTagNameNS(
    spreadsheetNamespace,
    "dimension",
  )[0];
  const dimensionRange = dimension?.getAttribute("ref").match(
    /^([A-Z]+\d+):([A-Z]+)(\d+)$/,
  );
  if (dimension && dimensionRange) {
    dimension.setAttribute(
      "ref",
      `${dimensionRange[1]}:${dimensionRange[2]}${Math.max(
        Number(dimensionRange[3]),
        output.length + 1,
      )}`,
    );
  }

  if (zip.file("xl/calcChain.xml")) {
    zip.remove("xl/calcChain.xml");
    const calculationChainRelationship = Array.from(
      relationshipsXml.getElementsByTagNameNS(
        "http://schemas.openxmlformats.org/package/2006/relationships",
        "Relationship",
      ),
    ).find((relationship) =>
      relationship.getAttribute("Type").endsWith("/calcChain"),
    );
    if (calculationChainRelationship) {
      calculationChainRelationship.parentNode.removeChild(
        calculationChainRelationship,
      );
    }
    zip.file(
      "xl/_rels/workbook.xml.rels",
      new XMLSerializer().serializeToString(relationshipsXml),
    );
    const contentTypesFile = zip.file("[Content_Types].xml");
    if (contentTypesFile) {
      const contentTypesXml = parseXml(
        await contentTypesFile.async("string"),
        "content types",
      );
      const calculationChainContentType = Array.from(
        contentTypesXml.getElementsByTagNameNS(
          "http://schemas.openxmlformats.org/package/2006/content-types",
          "Override",
        ),
      ).find(
        (override) =>
          override.getAttribute("PartName") === "/xl/calcChain.xml",
      );
      if (calculationChainContentType) {
        calculationChainContentType.parentNode.removeChild(
          calculationChainContentType,
        );
        zip.file(
          "[Content_Types].xml",
          new XMLSerializer().serializeToString(contentTypesXml),
        );
      }
    }
  }

  zip.file(worksheetPath, new XMLSerializer().serializeToString(worksheetXml));
  const blob = await zip.generateAsync({
    type: "blob",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = downloadFileName(originalFileName);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}

function App() {
  const inputRef = useRef(null);
  const templateBytesRef = useRef(null);
  const historySignInRequestedRef = useRef(false);
  const [fileName, setFileName] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selectedRows, setSelectedRows] = useState([]);
  const [companyDeployment, setCompanyDeployment] = useState("");
  const [companyDeploymentFocused, setCompanyDeploymentFocused] = useState(false);
  const [companyDeploymentSuggestions, setCompanyDeploymentSuggestions] =
    useState([]);
  const [companyHistoryStatus, setCompanyHistoryStatus] = useState("");
  const [companyHistoryStatusIsError, setCompanyHistoryStatusIsError] =
    useState(false);
  const [companyHistorySearchError, setCompanyHistorySearchError] =
    useState("");
  const [companyHistoryLoading, setCompanyHistoryLoading] = useState(false);
  const companyHistorySavedNamesRef = useRef(new Set());
  const [agents, setAgents] = useState([""]);
  const [agentOptions, setAgentOptions] = useState([]);
  const [trainingData, setTrainingData] = useState([]);
  const [trainingStatus, setTrainingStatus] = useState("Loading dataset…");
  const [templateReady, setTemplateReady] = useState(false);
  const [templateError, setTemplateError] = useState("");
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [analyticsEvents, setAnalyticsEvents] = useState(analyticsEventsValue);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsEmail, setAnalyticsEmail] = useState("");
  const [analyticsPassword, setAnalyticsPassword] = useState("");
  const [analyticsLoginError, setAnalyticsLoginError] = useState("");
  const [analyticsAccessToken, setAnalyticsAccessToken] = useState(
    () => sessionStorage.getItem("analytics-access-token") || "",
  );
  const [darkMode, setDarkMode] = useState(
    () => localStorage.getItem("dark-mode") === "true",
  );
  const [consentChoice, setConsentChoice] = useState(
    () => localStorage.getItem("namecraft-consent") || "",
  );
  const [showTerms, setShowTerms] = useState(false);

  useEffect(() => {
    localStorage.setItem("dark-mode", String(darkMode));
    document.body.classList.toggle("dark-page", darkMode);
    return () => document.body.classList.remove("dark-page");
  }, [darkMode]);

  useEffect(() => {
    fetch("./Files/2026%20Listing%20Format.xlsx")
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Template request failed (${response.status}).`);
        }
        return response.arrayBuffer();
      })
      .then((buffer) => {
        templateBytesRef.current = buffer;
        setTemplateReady(true);
      })
      .catch((error) => {
        setTemplateError(`Could not load the 2026 listing template: ${error.message}`);
      });
  }, []);

  useEffect(() => {
    recordAnalyticsEvent("page_view").then((event) => {
      if (event) {
        setAnalyticsEvents((current) => [event, ...current].slice(0, 1000));
      }
    });
  }, [consentChoice]);

  useEffect(() => {
    fetch("./dataset.json")
      .then((response) => {
        if (!response.ok)
          throw new Error(`Dataset request failed (${response.status}).`);
        return response.json();
      })
      .then((data) => {
        if (!Array.isArray(data))
          throw new Error("Dataset must contain an array of name examples.");
        setTrainingData(data);
        setTrainingStatus(`${data.length} learned examples loaded`);
      })
      .catch((error) => {
        setTrainingStatus("Parser fallback active");
        setError(`Could not load dataset.json: ${error.message}`);
      });
  }, []);

  useEffect(() => {
    fetch("./Files/LIST OF AGENTS.xlsx")
      .then((response) => {
        if (!response.ok)
          throw new Error(`Agent list request failed (${response.status}).`);
        return response.arrayBuffer();
      })
      .then((buffer) => {
        const workbook = XLSX.read(buffer, { type: "array" });
        const values = workbook.SheetNames.flatMap((sheetName) =>
          XLSX.utils
            .sheet_to_json(workbook.Sheets[sheetName], {
              header: 1,
              defval: "",
              raw: false,
            })
            .flat()
            .map((value) => clean(value).toUpperCase())
            .filter(Boolean),
        );
        setAgentOptions([...new Set(values)]);
      })
      .catch((error) =>
        setError(`Could not load the agent list: ${error.message}`),
      );
  }, []);

  useEffect(() => {
    const searchTerm = clean(companyDeployment);
    if (!analyticsAccessToken) {
      setCompanyDeploymentSuggestions([]);
      setCompanyHistorySearchError("");
      setCompanyHistoryLoading(false);
      return;
    }
    if (!searchTerm) {
      setCompanyDeploymentSuggestions([]);
      setCompanyHistorySearchError("");
      setCompanyHistoryLoading(false);
      return;
    }

    setCompanyDeploymentSuggestions([]);
    setCompanyHistorySearchError("");
    setCompanyHistoryLoading(true);
    let active = true;
    let controller;
    const timeout = window.setTimeout(async () => {
      const supabaseUrl = document
        .querySelector('meta[name="supabase-url"]')
        ?.content?.trim();
      const supabaseKey = document
        .querySelector('meta[name="supabase-anon-key"]')
        ?.content?.trim();
      if (!supabaseUrl || !supabaseKey) {
        if (active) {
          setCompanyHistorySearchError("Company history is not configured.");
          setCompanyHistoryLoading(false);
        }
        return;
      }

      controller = new AbortController();
      const params = new URLSearchParams({
        select: "name",
        name: `ilike.${searchTerm}%`,
        order: "name.asc",
        limit: "10",
      });
      try {
        const response = await requestCompanyHistory(
          `${supabaseUrl.replace(/\/$/, "")}/rest/v1/company_deployment_history?${params}`,
          {
            headers: {
              apikey: supabaseKey,
            },
            signal: controller.signal,
          },
        );
        if (!response.ok) {
          const message =
            response.status === 401
              ? "Your sign-in expired. Sign in again to load company history."
              : response.status === 403
                ? "History access was denied. Run the updated supabase-analytics.sql script."
                : response.status === 404
                  ? "Company history table was not found. Run supabase-analytics.sql in Supabase."
                  : `Search failed (${response.status}).`;
          throw new Error(message);
        }
        const matches = await response.json();
        if (!Array.isArray(matches)) {
          throw new Error("Supabase returned an invalid history response.");
        }
        if (active) {
          setCompanyDeploymentSuggestions(
            matches.map((match) => match.name).filter(Boolean),
          );
          setCompanyHistorySearchError("");
        }
      } catch (error) {
        if (active && error.name !== "AbortError") {
          setCompanyHistorySearchError(
            error.message.startsWith("Your sign-in") ||
              error.message.startsWith("History access") ||
              error.message.startsWith("Company history table")
              ? error.message
              : `Could not search company history: ${error.message}`,
          );
        }
      } finally {
        if (active) setCompanyHistoryLoading(false);
      }
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller?.abort();
    };
  }, [companyDeployment, analyticsAccessToken]);

  const processFile = (file) => {
    if (!file) return;
    setError("");
    if (file.size > 50 * 1024 * 1024) {
      setError("Maximum file size is 50 MB.");
      return;
    }
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      setError("Please upload an Excel workbook (.xlsx or .xls) or CSV file.");
      return;
    }
    recordAnalyticsEvent("file_upload", {
      file_type: file.name.split(".").pop()?.toLowerCase() || "",
      file_size_kb: Math.round(file.size / 1024),
    }).then((event) => {
      if (event) {
        setAnalyticsEvents((current) => [event, ...current].slice(0, 1000));
      }
    });
    setFileName(file.name);
    setIsProcessing(true);
    setPage(1);
    setSelectedRows([]);
    readWorkbook(
      file,
      trainingData,
      (workbookResult) => {
        setResult(workbookResult);
        setIsProcessing(false);
      },
      (message) => {
        setError(message);
        setIsProcessing(false);
      },
    );
  };

  const visibleRows =
    result?.rows.filter((row) =>
      [row.source, row.formatted, row.first, row.last]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
    ) || [];
  const pageSize = 50;
  const pageCount = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const pageRows = visibleRows.slice((page - 1) * pageSize, page * pageSize);
  const previewTableRef = useRef(null);
  const previewActionsRef = useRef(null);
  useEffect(() => {
    if (previewTableRef.current) previewTableRef.current.scrollTop = 0;
    if (previewActionsRef.current) previewActionsRef.current.scrollTop = 0;
  }, [page, query, visibleRows.length]);
  const syncPreviewScroll = (event, targetRef) => {
    const target = targetRef.current;
    if (target && target.scrollTop !== event.currentTarget.scrollTop) {
      target.scrollTop = event.currentTarget.scrollTop;
    }
  };
  const updateRow = (id, field, value) => {
    setResult((current) =>
      current
        ? {
            ...current,
            rows: current.rows.map((row) =>
              row.id === id
                ? {
                    ...row,
                    [field]: value,
                    formatted: formatNameParts(
                      field === "last" ? value : row.last,
                      field === "first" ? value : row.first,
                      field === "middle" ? value : row.middle,
                      field === "suffix" ? value : row.suffix,
                    ),
                  }
                : row,
            ),
          }
        : current,
    );
  };
  const joinMiddleWithFirst = (id) => {
    setResult((current) =>
      current
        ? {
            ...current,
            rows: current.rows.map((row) => {
              if (row.id !== id) return row;
              const first = [row.first, row.middle].filter(Boolean).join(" ");
              return {
                ...row,
                first,
                middle: "",
                formatted: formatNameParts(row.last, first, "", row.suffix),
              };
            }),
          }
        : current,
    );
  };
  const joinAllMiddleWithFirst = () => {
    setResult((current) =>
      current
        ? {
            ...current,
            rows: current.rows.map((row) => {
              if (!row.middle) return row;
              const first = [row.first, row.middle].filter(Boolean).join(" ");
              return {
                ...row,
                first,
                middle: "",
                formatted: formatNameParts(row.last, first, "", row.suffix),
              };
            }),
          }
        : current,
    );
  };
  const joinSelectedMiddleWithFirst = () => {
    setResult((current) =>
      current
        ? {
            ...current,
            rows: current.rows.map((row) => {
              if (!selectedRows.includes(row.id) || !row.middle) return row;
              const first = [row.first, row.middle].filter(Boolean).join(" ");
              return {
                ...row,
                first,
                middle: "",
                formatted: formatNameParts(row.last, first, "", row.suffix),
              };
            }),
          }
        : current,
    );
  };
  const joinFirstMiddleWordWithFirst = (id) => {
    setResult((current) =>
      current
        ? {
            ...current,
            rows: current.rows.map((row) => {
              if (row.id !== id || !row.middle) return row;
              const [firstMiddleWord, ...remainingMiddleWords] = clean(
                row.middle,
              ).split(" ");
              const first = [row.first, firstMiddleWord]
                .filter(Boolean)
                .join(" ");
              const middle = remainingMiddleWords.join(" ");
              return {
                ...row,
                first,
                middle,
                formatted: formatNameParts(row.last, first, middle, row.suffix),
              };
            }),
          }
        : current,
    );
  };
  const moveLastFirstWordToMiddle = (id) => {
    setResult((current) =>
      current
        ? {
            ...current,
            rows: current.rows.map((row) => {
              if (row.id !== id || !row.first) return row;
              const firstWords = clean(row.first).split(" ");
              if (firstWords.length < 2) return row;
              const lastFirstWord = firstWords.pop();
              const first = firstWords.join(" ");
              const middle = [lastFirstWord, row.middle]
                .filter(Boolean)
                .join(" ");
              return {
                ...row,
                first,
                middle,
                formatted: formatNameParts(row.last, first, middle, row.suffix),
              };
            }),
          }
        : current,
    );
  };
  const resetFile = () => {
    setResult((current) =>
      current ? { ...current, rows: current.originalRows } : current,
    );
    setCompanyDeployment("");
    setCompanyHistoryStatus("");
    setCompanyHistoryStatusIsError(false);
    setAgents([""]);
    setQuery("");
    setPage(1);
    setSelectedRows([]);
  };
  const toggleRowSelection = (id) => {
    setSelectedRows((current) =>
      current.includes(id)
        ? current.filter((rowId) => rowId !== id)
        : [...current, id],
    );
  };
  const togglePageSelection = () => {
    const pageIds = pageRows.map((row) => row.id);
    setSelectedRows((current) =>
      pageIds.every((id) => current.includes(id))
        ? current.filter((id) => !pageIds.includes(id))
        : [...new Set([...current, ...pageIds])],
    );
  };
  const exportWorkbook = async (rows) => {
    setError("");
    try {
      await downloadWorkbook(
        rows,
        fileName,
        companyDeployment,
        agents,
        templateBytesRef.current,
      );
    } catch (error) {
      setError(`Could not create the formatted workbook: ${error.message}`);
    }
  };
  const saveCompanyDeploymentHistory = async (value = companyDeployment) => {
    const name = clean(value);
    const nameKey = name.toLowerCase();
    if (
      !analyticsAccessToken ||
      !name ||
      companyHistorySavedNamesRef.current.has(nameKey)
    ) {
      return;
    }

    const supabaseUrl = document
      .querySelector('meta[name="supabase-url"]')
      ?.content?.trim();
    const supabaseKey = document
      .querySelector('meta[name="supabase-anon-key"]')
      ?.content?.trim();
    if (!supabaseUrl || !supabaseKey) {
      setCompanyHistoryStatus("Company history is not configured.");
      setCompanyHistoryStatusIsError(true);
      return;
    }

    setCompanyHistoryStatus("Saving company history automatically…");
    setCompanyHistoryStatusIsError(false);
    try {
      const response = await requestCompanyHistory(
        `${supabaseUrl.replace(/\/$/, "")}/rest/v1/company_deployment_history?on_conflict=name_key`,
        {
          method: "POST",
          headers: {
            apikey: supabaseKey,
            "Content-Type": "application/json",
            Prefer: "resolution=ignore-duplicates,return=minimal",
          },
          body: JSON.stringify({ name }),
        },
      );
      if (!response.ok) {
        const message =
          response.status === 401
            ? "Your sign-in expired. Sign in again to save company history."
            : response.status === 403
              ? "History access was denied. Run the updated supabase-analytics.sql script."
              : response.status === 404
                ? "Company history table was not found. Run supabase-analytics.sql in Supabase."
                : `Save failed (${response.status}).`;
        throw new Error(message);
      }
      companyHistorySavedNamesRef.current.add(nameKey);
      setCompanyDeploymentSuggestions((current) =>
        [name, ...current.filter((item) => item.toLowerCase() !== name.toLowerCase())]
          .sort((left, right) => left.localeCompare(right))
          .slice(0, 10),
      );
      setCompanyHistoryStatus("Automatically saved for all signed-in users.");
    } catch (error) {
      setCompanyHistoryStatus(
        error.message.startsWith("Your sign-in") ||
          error.message.startsWith("History access") ||
          error.message.startsWith("Company history table")
          ? error.message
          : `Could not save company history: ${error.message}`,
      );
      setCompanyHistoryStatusIsError(true);
    }
  };
  useEffect(() => {
    const name = clean(companyDeployment);
    const nameKey = name.toLowerCase();
    if (
      !analyticsAccessToken ||
      companyDeploymentFocused ||
      !name ||
      companyHistorySavedNamesRef.current.has(nameKey)
    ) {
      return;
    }
    const timeout = window.setTimeout(() => {
      if (!companyHistorySavedNamesRef.current.has(nameKey)) {
        saveCompanyDeploymentHistory(name);
      }
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [companyDeployment, companyDeploymentFocused, analyticsAccessToken]);
  const downloadSelected = () => {
    const selected =
      result?.rows.filter((row) => selectedRows.includes(row.id)) || [];
    if (selected.length) {
      recordAnalyticsEvent("workbook_download", {
        row_count: selected.length,
        download_type: "selected",
      }).then((event) => {
        if (event) {
          setAnalyticsEvents((current) => [event, ...current].slice(0, 1000));
        }
      });
      exportWorkbook(selected);
    }
  };
  const downloadFormatted = () => {
    recordAnalyticsEvent("workbook_download", {
      row_count: result.rows.length,
      download_type: "formatted",
    }).then((event) => {
      if (event) {
        setAnalyticsEvents((current) => [event, ...current].slice(0, 1000));
      }
    });
    exportWorkbook(result.rows);
  };

  const now = Date.now();
  const recentEvents = analyticsEvents.filter(
    (event) => now - new Date(event.event_at).getTime() <= 30 * 24 * 60 * 60 * 1000,
  );
  const pageViews = recentEvents.filter((event) => event.event_type === "page_view");
  const uploads = recentEvents.filter((event) => event.event_type === "file_upload");
  const downloads = recentEvents.filter((event) => event.event_type === "workbook_download");
  const formattedRows = downloads.reduce(
    (total, event) => total + (Number(event.metadata?.row_count) || 0),
    0,
  );
  const uniqueVisitors = new Set(
    recentEvents.map((event) => event.visitor_id).filter(Boolean),
  ).size;
  const activity = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    const next = new Date(date);
    next.setDate(next.getDate() + 1);
    const count = recentEvents.filter((event) => {
      const eventDate = new Date(event.event_at);
      return eventDate >= date && eventDate < next;
    }).length;
    return {
      label: date.toLocaleDateString(undefined, { weekday: "short" }),
      count,
    };
  });
  const maxActivity = Math.max(1, ...activity.map((day) => day.count));

  const clearAnalyticsSession = () => {
    sessionStorage.removeItem("analytics-access-token");
    sessionStorage.removeItem("analytics-refresh-token");
    setAnalyticsAccessToken("");
  };

  const refreshAnalyticsSession = async () => {
    const supabaseUrl = document.querySelector('meta[name="supabase-url"]')?.content?.trim();
    const supabaseKey = document.querySelector('meta[name="supabase-anon-key"]')?.content?.trim();
    const refreshToken = sessionStorage.getItem("analytics-refresh-token");
    if (!refreshToken) return "";
    if (!supabaseUrl || !supabaseKey) {
      throw new Error("Supabase authentication is not configured.");
    }

    const response = await fetch(
      `${supabaseUrl.replace(/\/$/, "")}/auth/v1/token?grant_type=refresh_token`,
      {
        method: "POST",
        headers: {
          apikey: supabaseKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
      },
    );
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 400 || response.status === 401) {
        clearAnalyticsSession();
        throw new Error("Your analytics session has expired. Sign in again.");
      }
      throw new Error(
        data.error_description || data.msg || `Session refresh failed (${response.status}).`,
      );
    }
    if (!data.access_token || !data.refresh_token) {
      throw new Error("Supabase returned incomplete session refresh data.");
    }

    sessionStorage.setItem("analytics-access-token", data.access_token);
    sessionStorage.setItem("analytics-refresh-token", data.refresh_token);
    setAnalyticsAccessToken(data.access_token);
    return data.access_token;
  };

  const requestCompanyHistory = async (url, options) => {
    const fetchWithToken = (token) =>
      fetch(url, {
        ...options,
        headers: {
          ...options.headers,
          Authorization: `Bearer ${token}`,
        },
      });
    let response = await fetchWithToken(analyticsAccessToken);
    if (response.status === 401) {
      const refreshedAccessToken = await refreshAnalyticsSession();
      if (refreshedAccessToken) {
        response = await fetchWithToken(refreshedAccessToken);
      }
    }
    if (response.status === 401) clearAnalyticsSession();
    return response;
  };

  const loadSupabaseAnalytics = async (accessToken = analyticsAccessToken) => {
    setAnalyticsLoading(true);
    const supabaseUrl = document.querySelector('meta[name="supabase-url"]')?.content?.trim();
    const supabaseKey = document.querySelector('meta[name="supabase-anon-key"]')?.content?.trim();
    try {
      if (!supabaseUrl || !supabaseKey || !accessToken) return;

      const analyticsUrl = `${supabaseUrl.replace(/\/$/, "")}/rest/v1/analytics_events?event_at=gte.${new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()}&select=*&order=event_at.desc&limit=1000`;
      const fetchEvents = (token) =>
        fetch(analyticsUrl, {
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${token}`,
          },
        });
      let response = await fetchEvents(accessToken);
      if (response.status === 401) {
        const refreshedAccessToken = await refreshAnalyticsSession();
        if (refreshedAccessToken) {
          response = await fetchEvents(refreshedAccessToken);
        }
      }
      if (response.ok) {
        const remoteEvents = await response.json();
        if (Array.isArray(remoteEvents)) {
          setAnalyticsEvents(remoteEvents);
          localStorage.setItem("analytics-events", JSON.stringify(remoteEvents));
        }
      } else if (response.status === 401) {
        clearAnalyticsSession();
        setAnalyticsLoginError("Your analytics session has expired. Sign in again.");
      } else {
        throw new Error(`Analytics refresh failed (${response.status}).`);
      }
    } catch (error) {
      setAnalyticsLoginError(error.message || "Could not connect to Supabase.");
    } finally {
      setAnalyticsLoading(false);
    }
  };

  const signInAnalytics = async (event) => {
    event.preventDefault();
    setAnalyticsLoading(true);
    setAnalyticsLoginError("");
    const supabaseUrl = document.querySelector('meta[name="supabase-url"]')?.content?.trim();
    const supabaseKey = document.querySelector('meta[name="supabase-anon-key"]')?.content?.trim();
    try {
      const response = await fetch(
        `${supabaseUrl.replace(/\/$/, "")}/auth/v1/token?grant_type=password`,
        {
          method: "POST",
          headers: {
            apikey: supabaseKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email: analyticsEmail.trim(),
            password: analyticsPassword,
          }),
        },
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error_description || data.msg || "Invalid email or password.");
      }
      if (!data.access_token || !data.refresh_token) {
        throw new Error("Supabase returned incomplete sign-in data.");
      }
      sessionStorage.setItem("analytics-access-token", data.access_token);
      sessionStorage.setItem("analytics-refresh-token", data.refresh_token);
      setAnalyticsAccessToken(data.access_token);
      setAnalyticsPassword("");
      setAnalyticsLoginError("");
      if (historySignInRequestedRef.current) {
        historySignInRequestedRef.current = false;
        setShowAnalytics(false);
      } else {
        loadSupabaseAnalytics(data.access_token);
      }
    } catch (error) {
      setAnalyticsLoginError(error.message);
    } finally {
      setAnalyticsLoading(false);
    }
  };

  const signOutAnalytics = () => {
    clearAnalyticsSession();
    setAnalyticsPassword("");
    setAnalyticsLoginError("");
    setCompanyHistoryStatus("");
    setCompanyHistoryStatusIsError(false);
  };

  const openAnalytics = () => {
    if (showAnalytics) {
      historySignInRequestedRef.current = false;
      setShowAnalytics(false);
      return;
    }
    setShowAnalytics(true);
    if (analyticsAccessToken) loadSupabaseAnalytics();
  };
  const requestCompanyHistorySignIn = () => {
    historySignInRequestedRef.current = true;
    setAnalyticsLoginError("");
    setShowAnalytics(true);
  };

  return (
    <main className={`app-shell${darkMode ? " dark-mode" : ""}`}>
      {!consentChoice && (
        <aside className="consent-banner" role="dialog" aria-label="Terms and consent">
          <div className="consent-copy">
            <strong>Privacy and terms</strong>
            <p>
              We use optional analytics to record page views and workbook activity.
              Uploaded workbook contents stay in your browser and are not uploaded.
              Company/deployment history is available only to signed-in users.
              <button
                className="consent-terms-button"
                type="button"
                onClick={() => setShowTerms((current) => !current)}
              >
                {showTerms ? "Hide details" : "View details"}
              </button>
            </p>
            {showTerms && (
              <p className="consent-details">
                By accepting, limited usage events and metadata may be saved in this
                browser and, when available, in Supabase. You may choose necessary
                storage only to disable analytics.
              </p>
            )}
          </div>
          <div className="consent-actions">
            <button
              className="consent-secondary"
              type="button"
              onClick={() => {
                localStorage.setItem("namecraft-consent", "necessary");
                localStorage.removeItem("analytics-events");
                setConsentChoice("necessary");
              }}
            >
              Necessary only
            </button>
            <button
              className="consent-primary"
              type="button"
              onClick={() => {
                localStorage.setItem("namecraft-consent", "accepted");
                setConsentChoice("accepted");
              }}
            >
              Accept
            </button>
          </div>
        </aside>
      )}
      <nav className="topbar">
        <button
          className="header-brand"
          type="button"
          onClick={() => {
            historySignInRequestedRef.current = false;
            setShowAnalytics(false);
          }}
        >
          <img src="./Files/Giggling%20Platypus.png" alt="" />
          <span>formatter</span>
        </button>
        <div className="topbar-nav" role="tablist" aria-label="Main navigation">
          <button
            className={`nav-tab${!showAnalytics ? " is-active" : ""}`}
            type="button"
            role="tab"
            aria-selected={!showAnalytics}
            onClick={() => {
              historySignInRequestedRef.current = false;
              setShowAnalytics(false);
            }}
          >
            For Encoding
          </button>
          <button
            className={`nav-tab${showAnalytics ? " is-active" : ""}`}
            type="button"
            role="tab"
            aria-selected={showAnalytics}
            onClick={() => {
              if (!showAnalytics) openAnalytics();
            }}
          >
            Dashboard
          </button>
        </div>
        <div className="topbar-actions">
          <button
            className="theme-toggle"
            type="button"
            aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            onClick={() => setDarkMode((current) => !current)}
          >
            {darkMode ? "☀" : "☾"}
          </button>
          <img
            className="topbar-avatar"
            src="./Files/Giggling%20Platypus.png"
            alt="Giggling Platypus"
          />
        </div>
      </nav>
      {(error || templateError) && (
        <div className="error-banner">! {error || templateError}</div>
      )}

      {showAnalytics ? (
        <section className="analytics-section">
          <div className="eyebrow"><span className="status-dot"></span> WEBSITE ANALYTICS</div>
          {!analyticsAccessToken ? (
            <div className="analytics-login-card">
              <h1>Company sign-in</h1>
              <p>Sign in with your Supabase account to access company history and analytics.</p>
              <form onSubmit={signInAnalytics}>
                <label className="analytics-login-field">
                  Email
                  <input type="email" value={analyticsEmail} onChange={(event) => setAnalyticsEmail(event.target.value)} autoComplete="email" required />
                </label>
                <label className="analytics-login-field">
                  Password
                  <input type="password" value={analyticsPassword} onChange={(event) => setAnalyticsPassword(event.target.value)} autoComplete="current-password" required />
                </label>
                {analyticsLoginError && <div className="error-banner">{analyticsLoginError}</div>}
                <button className="download-button analytics-login-button" type="submit" disabled={analyticsLoading}>
                  {analyticsLoading ? "Signing in…" : "Sign in"}
                </button>
              </form>
            </div>
          ) : (
          <>
          <div className="analytics-heading">
            <div>
              <h1>Usage overview</h1>
              <p>Activity from the last 30 days</p>
            </div>
            <div className="analytics-heading-actions">
              <button className="secondary-button" type="button" onClick={() => loadSupabaseAnalytics()} disabled={analyticsLoading}>
                {analyticsLoading ? "Refreshing…" : "Refresh"}
              </button>
              <button className="secondary-button" type="button" onClick={signOutAnalytics}>Sign out</button>
            </div>
          </div>
          <div className="analytics-cards">
            <div className="analytics-card"><span>PAGE VISITS</span><strong>{pageViews.length}</strong><small>{uniqueVisitors} unique visitors</small></div>
            <div className="analytics-card"><span>FILES UPLOADED</span><strong>{uploads.length}</strong><small>workbooks processed</small></div>
            <div className="analytics-card"><span>DOWNLOADS</span><strong>{downloads.length}</strong><small>formatted exports</small></div>
            <div className="analytics-card"><span>ROWS FORMATTED</span><strong>{formattedRows.toLocaleString()}</strong><small>across downloads</small></div>
          </div>
          <div className="analytics-grid">
            <div className="analytics-panel">
              <h2>Activity this week</h2>
              <div className="activity-chart">
                {activity.map((day) => (
                  <div className="activity-bar-column" key={day.label}>
                    <strong>{day.count}</strong>
                    <div className="activity-bar-track">
                      <span style={{ height: `${Math.max(day.count ? 12 : 3, (day.count / maxActivity) * 100)}%` }}></span>
                    </div>
                    <small>{day.label}</small>
                  </div>
                ))}
              </div>
            </div>
            <div className="analytics-panel">
              <h2>Recent activity</h2>
              {recentEvents.length ? (
                <div className="analytics-table-wrap">
                  <table className="analytics-table">
                    <thead><tr><th>Event</th><th>Details</th><th>When</th></tr></thead>
                    <tbody>
                      {recentEvents.slice(0, 12).map((event) => (
                        <tr key={event.id || `${event.event_type}-${event.event_at}`}>
                          <td>{event.event_type.replaceAll("_", " ")}</td>
                          <td>{event.metadata?.row_count ? `${event.metadata.row_count} rows` : event.metadata?.file_type ? `${event.metadata.file_type.toUpperCase()} file` : "—"}</td>
                          <td>{new Date(event.event_at).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="analytics-empty">No usage activity yet.</p>
              )}
            </div>
          </div>
          <p className="analytics-note">
            Shared analytics are connected to Supabase. Recent activity is
            cached in this browser when Supabase is unavailable.
          </p>
          </>
          )}
        </section>
      ) : (
      <>
      {!result && (
      <section className="upload-card">
        <header className="upload-card-heading">
          <h1>Upload Your Dataset</h1>
          <p>Drag and drop or browse to select your file</p>
        </header>
        <div
          className={`dropzone${isDragging ? " is-dragging" : ""}`}
          onDragOver={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            processFile(event.dataTransfer.files[0]);
          }}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              inputRef.current?.click();
            }
          }}
          role="button"
          tabIndex={0}
          aria-label="Upload a CSV or Excel file"
        >
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => processFile(event.target.files[0])}
          />
          <div className="upload-content">
            <div className="upload-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <path d="M7 3.75h7l4 4v12.5H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z" />
                <path d="M14 4v4h4M9 12h6M9 15h6M9 18h3" />
              </svg>
            </div>
            <strong>Drop your file here or click to browse</strong>
            <span>Supported formats: CSV, XLSX, XLS</span>
            <span>Maximum file size: 50 MB</span>
            <span className="upload-status" role="status">
              {isProcessing ? "Processing your file…" : "Select a file to get started"}
            </span>
          </div>
        </div>
        <div className="dataset-status">
          <span className="dataset-status-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="M7 3.75h7l4 4v12.5H7a2 2 0 0 1-2-2v-12.5a2 2 0 0 1 2-2Z" />
              <path d="M14 4v4h4M9 12h6M9 15h6" />
            </svg>
          </span>
          <span>
            <strong>Dataset Type Detected</strong>
            <small>
              {result
                ? `Detected as: ${datasetTypeLabel(result)}`
                : "Upload a file to identify its data format"}
            </small>
          </span>
        </div>
        {!templateReady && !templateError && (
          <p className="template-loading" role="status">
            Preparing the download template…
          </p>
        )}
      </section>
      )}

      {result && (
        <section className="results-section">
          <div className="preview-toolbar">
            <div className="preview-inputs">
              <div className="company-history-field">
                <label className="company-field">
                  Company / Deployment
                  <input
                    list="company-deployment-history-options"
                    value={companyDeployment}
                    maxLength={200}
                    onChange={(event) => {
                      setCompanyDeployment(event.target.value);
                      setCompanyHistoryStatus("");
                      setCompanyHistoryStatusIsError(false);
                      setCompanyHistorySearchError("");
                    }}
                    onFocus={() => setCompanyDeploymentFocused(true)}
                    onBlur={() => setCompanyDeploymentFocused(false)}
                    placeholder="Type company name"
                  />
                </label>
                <datalist id="company-deployment-history-options">
                  {companyDeploymentSuggestions.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                <div className="company-history-note">
                  {!analyticsAccessToken && (
                    <div className="company-history-actions">
                      <button
                        className="company-history-login"
                        type="button"
                        onClick={requestCompanyHistorySignIn}
                      >
                        Sign in to access history
                      </button>
                    </div>
                  )}
                  <small>
                    {analyticsAccessToken
                      ? "When you leave this field, the name is automatically saved and available to all signed-in users."
                      : "Sign in to search saved names. Names entered while signed in are automatically saved for all signed-in users."}
                  </small>
                  {companyHistoryLoading && (
                    <small role="status" aria-live="polite">
                      Loading saved company names…
                    </small>
                  )}
                  {companyHistorySearchError && (
                    <small
                      className="company-history-status is-error"
                      role="status"
                      aria-live="polite"
                    >
                      {companyHistorySearchError}
                    </small>
                  )}
                  {companyHistoryStatus && (
                    <small
                      className={
                        companyHistoryStatusIsError
                          ? "company-history-status is-error"
                          : "company-history-status"
                      }
                      role="status"
                      aria-live="polite"
                    >
                      {companyHistoryStatus}
                    </small>
                  )}
                </div>
              </div>
              <div className="agent-inputs">
                {agents.map((agentValue, index) => (
                  <label className="company-field agent-field" key={`agent-${index}`}>
                    Agent {index + 1}
                    <span className="agent-control">
                      <input
                        list="agent-options"
                        value={agentValue}
                        onChange={(event) =>
                          setAgents((current) => current.map((value, agentIndex) =>
                            agentIndex === index ? event.target.value.toUpperCase() : value,
                          ))
                        }
                        placeholder="Type agent name"
                      />
                      {index === agents.length - 1 && (
                        <button
                          className="add-agent-button"
                          type="button"
                          title="Add another agent"
                          onClick={() => setAgents((current) => [...current, ""])}
                        >
                          +
                        </button>
                      )}
                    </span>
                  </label>
                ))}
              </div>
              <datalist id="agent-options">
                {agentOptions.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
            </div>
            <div className="preview-actions">
              <button
                className="secondary-button"
                type="button"
                onClick={() => {
                  setResult(null);
                  setFileName("");
                  setQuery("");
                  setPage(1);
                  setSelectedRows([]);
                  setCompanyDeployment("");
                  setCompanyHistoryStatus("");
                  setCompanyHistoryStatusIsError(false);
                  setAgents([""]);
                }}
              >
                Upload Another
              </button>
              <button
                className="secondary-button"
                type="button"
                onClick={resetFile}
              >
                Reset File
              </button>
              <button
                className="secondary-button"
                type="button"
                disabled={!selectedRows.length || !templateReady}
                onClick={downloadSelected}
              >
                ↓ Selected ({selectedRows.length})
              </button>
              <button
                className="formatted-button"
                type="button"
                disabled={!templateReady}
                onClick={downloadFormatted}
              >
                ↓ Download
              </button>
            </div>
          </div>
          <div
            className={`preview-layout${pageRows.length ? "" : " has-no-actions"}`}
          >
            <div className="preview-card">
              <div className="preview-card-heading">
                <span className="preview-card-icon" aria-hidden="true">▤</span>
                <div>
                  <h2>Payor Name Preview</h2>
                  <p>
                    First {pageRows.length} rows of{" "}
                    {result.rows.length.toLocaleString()} total records
                    <span> · {fileName} · {result.sheetName}</span>
                  </p>
                </div>
                <div className="preview-tools">
                  <button
                    className="join-all-button"
                    type="button"
                    title="Move the complete middle name into the first name for every row"
                    onClick={joinAllMiddleWithFirst}
                  >
                    ALL
                  </button>
                  <label className="search-box">
                    ⌕
                    <input
                      value={query}
                      onChange={(event) => {
                        setQuery(event.target.value);
                        setPage(1);
                      }}
                      placeholder="Search payor names…"
                    />
                  </label>
                </div>
              </div>
              <div
                className="table-wrap"
                ref={previewTableRef}
                onScroll={(event) =>
                  syncPreviewScroll(event, previewActionsRef)
                }
              >
                <table>
                  <thead>
                    <tr>
                      <th>
                        <input
                          type="checkbox"
                          checked={
                            pageRows.length > 0 &&
                            pageRows.every((row) =>
                              selectedRows.includes(row.id),
                            )
                          }
                          onChange={togglePageSelection}
                          aria-label="Select all rows on this page"
                        />
                      </th>
                      <th>#</th>
                      <th>PAYOR NAME</th>
                      <th>FIRST NAME</th>
                      <th>MIDDLE NAME</th>
                      <th>LAST NAME</th>
                      <th>SUFFIX</th>
                      <th>BIRTHDAY</th>
                      <th>MEMBERSHIP FEE</th>
                      <th>FORMATTED NAME</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((row) => (
                      <tr key={row.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedRows.includes(row.id)}
                            onChange={() => toggleRowSelection(row.id)}
                            aria-label={`Select row ${row.id}`}
                          />
                        </td>
                        <td className="row-number">
                          {String(row.id).padStart(2, "0")}
                        </td>
                        <td className="muted">{row.source || "—"}</td>
                        <td>
                          <input
                            className="name-edit"
                            value={row.first}
                            onChange={(event) =>
                              updateRow(row.id, "first", event.target.value)
                            }
                          />
                        </td>
                        <td>
                          <input
                            className="name-edit"
                            value={row.middle}
                            onChange={(event) =>
                              updateRow(row.id, "middle", event.target.value)
                            }
                          />
                        </td>
                        <td>
                          <input
                            className="name-edit"
                            value={row.last}
                            onChange={(event) =>
                              updateRow(row.id, "last", event.target.value)
                            }
                          />
                        </td>
                        <td>
                          <input
                            className="name-edit suffix-edit"
                            value={row.suffix}
                            onChange={(event) =>
                              updateRow(row.id, "suffix", event.target.value)
                            }
                          />
                        </td>
                        <td>
                          <input
                            className="name-edit birthday-edit"
                            type="date"
                            value={dateInputValue(row.birthDate)}
                            onChange={(event) =>
                              updateRow(row.id, "birthDate", event.target.value)
                            }
                            aria-label={`Birthday for row ${row.id}`}
                          />
                        </td>
                        <td className="fee-value">
                          {row.membershipFee || "—"}
                        </td>
                        <td className="formatted">
                          {row.formatted || "Needs review"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {visibleRows.length > 0 && (
                <div className="pagination">
                  <span>
                    Showing {(page - 1) * pageSize + 1}–
                    {Math.min(page * pageSize, visibleRows.length)} of{" "}
                    {visibleRows.length}
                  </span>
                  <div>
                    <button
                      className="pagination-button"
                      disabled={page === 1}
                      onClick={() => setPage((current) => current - 1)}
                    >
                      Previous
                    </button>
                    <strong>
                      Page {page} of {pageCount}
                    </strong>
                    <button
                      className="pagination-button"
                      disabled={page === pageCount}
                      onClick={() => setPage((current) => current + 1)}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
              {!visibleRows.length && (
                <div className="empty-state">No names match “{query}”.</div>
              )}
            </div>
            {pageRows.length > 0 && (
              <aside className="preview-actions-panel">
                <div className="preview-actions-heading">
                  <h2>Row Actions</h2>
                  <p>Adjust names</p>
                </div>
                <div
                  className="preview-actions-table-wrap"
                  ref={previewActionsRef}
                  onScroll={(event) =>
                    syncPreviewScroll(event, previewTableRef)
                  }
                >
                  <table>
                    <thead>
                      <tr>
                        <th>ACTION</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <div className="preview-row-action-buttons">
                              <button
                                className="join-button join-first-word-button"
                                type="button"
                                title="Move only the first word of the middle name into the first name for this row"
                                disabled={!row.middle}
                                onClick={() =>
                                  joinFirstMiddleWordWithFirst(row.id)
                                }
                                aria-label={`Move first middle-name word to first name for row ${row.id}`}
                              >
                                ←
                              </button>
                              <button
                                className="join-button move-first-to-middle-button"
                                type="button"
                                title="Move the last word of the first name into the beginning of the middle name for this row"
                                disabled={!row.first || !row.first.includes(" ")}
                                onClick={() =>
                                  moveLastFirstWordToMiddle(row.id)
                                }
                                aria-label={`Move last first-name word to middle name for row ${row.id}`}
                              >
                                →
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="preview-actions-footer" aria-hidden="true" />
              </aside>
            )}
          </div>
        </section>
      )}
      </>
      )}
      <footer>
        <span className="privacy-note">
          Local processing · Your file stays in your browser ·{" "}
          <b className="creator-watermark">Built by Gelo Andrei Nerona</b>{" "}
          <img
            className="footer-easter-egg"
            src="./Files/Giggling%20Platypus.png"
            alt="Giggling Platypus"
          />
        </span>
      </footer>
    </main>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
