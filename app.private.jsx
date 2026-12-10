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

function downloadWorkbook(rows, originalFileName, companyDeployment, agents) {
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
  const sheet = XLSX.utils.json_to_sheet(output);
  const memberFormulaColumns = [
    ["F", "first"],
    ["G", "middle"],
    ["H", "last"],
    ["I", "suffix"],
  ];
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const rowNumber = rowIndex + 2;
    for (const [memberColumn, field] of memberFormulaColumns) {
      sheet[`${memberColumn}${rowNumber}`] = {
        t: "s",
        v: uppercaseValue(rows[rowIndex][field]),
      };
    }
  }
  const lastColumn = XLSX.utils.encode_col(Object.keys(output[0]).length - 1);
  const lastRow = output.length + 1;
  sheet["!autofilter"] = { ref: `A1:${lastColumn}${lastRow}` };
  sheet["!cols"] = [
    { wch: 24 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
    { wch: 14 },
    { wch: 20 },
    { wch: 20 },
    { wch: 20 },
    { wch: 14 },
    { wch: 14 },
    { wch: 9 },
    { wch: 16 },
    { wch: 18 },
    { wch: 20 },
    { wch: 20 },
    { wch: 18 },
    { wch: 28 },
    { wch: 14 },
    { wch: 14 },
  ];
  const border = {
    top: { style: "thin", color: { rgb: "D9E5EE" } },
    bottom: { style: "thin", color: { rgb: "D9E5EE" } },
    left: { style: "thin", color: { rgb: "D9E5EE" } },
    right: { style: "thin", color: { rgb: "D9E5EE" } },
  };
  for (let column = 0; column < Object.keys(output[0]).length; column += 1) {
    const headerCell = sheet[XLSX.utils.encode_cell({ r: 0, c: column })];
    headerCell.s = {
      font: {
        name: "Aptos Display",
        sz: 11,
        bold: true,
        color: { rgb: "FFFFFF" },
      },
      fill: { fgColor: { rgb: "155A85" } },
      alignment: { horizontal: "center", vertical: "center", wrapText: true },
      border,
    };
    for (let row = 1; row < lastRow; row += 1) {
      const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
      if (!cell) continue;
      cell.s = {
        font: { name: "Aptos", sz: 10, color: { rgb: "17324D" } },
        fill: { fgColor: { rgb: row % 2 ? "F3F8FC" : "FFFFFF" } },
        alignment: { vertical: "center", wrapText: true },
        border,
      };
    }
  }
  sheet["!rows"] = [{ hpt: 30 }, ...Array(output.length).fill({ hpt: 22 })];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Main Encoding");
  XLSX.writeFile(book, downloadFileName(originalFileName), {
    cellStyles: true,
  });
}

function App() {
  const inputRef = useRef(null);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selectedRows, setSelectedRows] = useState([]);
  const [companyDeployment, setCompanyDeployment] = useState("");
  const [agents, setAgents] = useState([""]);
  const [agentOptions, setAgentOptions] = useState([]);
  const [trainingData, setTrainingData] = useState([]);
  const [trainingStatus, setTrainingStatus] = useState("Loading dataset…");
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

  const processFile = (file) => {
    if (!file) return;
    setError("");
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
    setPage(1);
    setSelectedRows([]);
    readWorkbook(file, trainingData, setResult, setError);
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
      downloadWorkbook(selected, fileName, companyDeployment, agents);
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
    downloadWorkbook(result.rows, fileName, companyDeployment, agents);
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

  const loadSupabaseAnalytics = async (accessToken = analyticsAccessToken) => {
    setAnalyticsLoading(true);
    const supabaseUrl = document.querySelector('meta[name="supabase-url"]')?.content?.trim();
    const supabaseKey = document.querySelector('meta[name="supabase-anon-key"]')?.content?.trim();
    if (supabaseUrl && supabaseKey && accessToken) {
      try {
        const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        const response = await fetch(
          `${supabaseUrl.replace(/\/$/, "")}/rest/v1/analytics_events?event_at=gte.${cutoff}&select=*&order=event_at.desc&limit=1000`,
          {
            headers: {
              apikey: supabaseKey,
              Authorization: `Bearer ${accessToken}`,
            },
          },
        );
        if (response.ok) {
          const remoteEvents = await response.json();
          if (Array.isArray(remoteEvents)) {
            setAnalyticsEvents(remoteEvents);
            localStorage.setItem("analytics-events", JSON.stringify(remoteEvents));
          }
        } else if (response.status === 401) {
          sessionStorage.removeItem("analytics-access-token");
          setAnalyticsAccessToken("");
          setAnalyticsLoginError("Your analytics session has expired. Sign in again.");
        }
      } catch {
        setAnalyticsLoginError("Could not connect to Supabase.");
      }
    }
    setAnalyticsLoading(false);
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
      sessionStorage.setItem("analytics-access-token", data.access_token);
      setAnalyticsAccessToken(data.access_token);
      setAnalyticsPassword("");
      setAnalyticsLoginError("");
      loadSupabaseAnalytics(data.access_token);
    } catch (error) {
      setAnalyticsLoginError(error.message);
    } finally {
      setAnalyticsLoading(false);
    }
  };

  const signOutAnalytics = () => {
    sessionStorage.removeItem("analytics-access-token");
    setAnalyticsAccessToken("");
    setAnalyticsPassword("");
    setAnalyticsLoginError("");
  };

  const openAnalytics = () => {
    if (showAnalytics) {
      setShowAnalytics(false);
      return;
    }
    setShowAnalytics(true);
    if (analyticsAccessToken) loadSupabaseAnalytics();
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
        <div className="topbar-actions">
          <button
            className="theme-toggle"
            type="button"
            onClick={() => setDarkMode((current) => !current)}
          >
            {darkMode ? "☀ LIGHT" : "☾ DARK"}
          </button>
          <button className="theme-toggle" type="button" onClick={openAnalytics}>
            {showAnalytics ? "FORMATTER" : "SEE ANALYTICS"}
          </button>
        </div>
      </nav>

      {showAnalytics ? (
        <section className="analytics-section">
          <div className="eyebrow"><span className="status-dot"></span> WEBSITE ANALYTICS</div>
          {!analyticsAccessToken ? (
            <div className="analytics-login-card">
              <h1>Private analytics</h1>
              <p>Sign in with your Supabase account to view website activity.</p>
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
              <button className="secondary-button" type="button" onClick={loadSupabaseAnalytics} disabled={analyticsLoading}>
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
      <section className="hero">
        <div className="eyebrow">
          <span className="status-dot"></span> {trainingStatus.toUpperCase()}
        </div>
        <h1>
          For Encoding
        </h1>
        <p>
          Drop in your Excel list. Separate, clean, and format every name
          into a consistent, download-ready file.
        </p>
        {!result && (
          <div
            className={`dropzone ${isDragging ? "is-dragging" : ""}`}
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
          >
            <div className="upload-icon">↑</div>
            <div>
              <strong>Drop your Excel file here</strong>
              <span>or click to browse from your computer</span>
            </div>
            <button className="browse-button" type="button">
              Browse files
            </button>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(event) => processFile(event.target.files[0])}
            />
          </div>
        )}
        {error && <div className="error-banner">! {error}</div>}
        {fileName && !result && (
          <div className="file-pill">
            ◫ {fileName}
            <span>Reading workbook…</span>
          </div>
        )}
      </section>

      {!result && (
        <section className="training-section">
          <div className="section-label">HOW IT FORMATS</div>
          <div className="training-card">
            <div className="training-copy">
              <h2>Reference dataset loaded.</h2>
              <p>
                The formatter checks dataset.json first for known Payor Name
                patterns, then uses the parser for names not found in the
                dataset.
              </p>
            </div>
            <div className="example-list">
              {mockupTrainingExamples.map((example) => (
                <div className="example-row" key={example[0]}>
                  <span>{example[0]}</span>
                  <b>→</b>
                  <strong>
                    {example[1]}, {example[2]}
                    {example[3] ? ` ${example[3]}` : ""}
                  </strong>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {result && (
        <section className="results-section">
          <div className="results-heading">
            <div>
              <div className="eyebrow">
                <span className="status-dot"></span> PREVIEW READY
              </div>
              <h2>{result.rows.length} names formatted</h2>
              <p className="file-meta">
                ◫ {fileName} <span>·</span> Sheet: {result.sheetName}
              </p>
            </div>
            <div className="actions">
              <button className="secondary-button" onClick={resetFile}>
                Reset file
              </button>
              <button
                className="secondary-button"
                onClick={() => {
                  setResult(null);
                  setFileName("");
                  setQuery("");
                  setPage(1);
                  setSelectedRows([]);
                  setCompanyDeployment("");
                  setAgents([""]);
                }}
              >
                Upload another
              </button>
              <button
                className="secondary-button"
                disabled={!selectedRows.length}
                onClick={downloadSelected}
              >
                ↓ Selected ({selectedRows.length})
              </button>
              <button className="formatted-button" onClick={downloadFormatted}>
                ↓ Download
              </button>
            </div>
          </div>
          <div className="preview-toolbar">
            <div className="preview-title">
              <span className="table-icon">▤</span> PAYOR NAME PREVIEW
            </div>
            <div className="preview-inputs">
              <label className="company-field">
                Company / Deployment
                <input
                  value={companyDeployment}
                  onChange={(event) => setCompanyDeployment(event.target.value)}
                  placeholder="Type company name"
                />
              </label>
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
            <div className="preview-tools">
              <button
                className="join-all-button"
                type="button"
                title="Move the complete middle name into the first name for every row"
                onClick={joinAllMiddleWithFirst}
              >
                ALL
              </button>
              <button
                className="join-all-button"
                type="button"
                title="Download only selected rows"
                disabled={!selectedRows.length}
                onClick={downloadSelected}
              >
                ↓ {selectedRows.length}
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
          {visibleRows.length > 0 && (
            <div className="pagination pagination-top">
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
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      checked={
                        pageRows.length > 0 &&
                        pageRows.every((row) => selectedRows.includes(row.id))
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
                  <th>ACTION</th>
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
                    <td className="fee-value">{row.membershipFee || "—"}</td>
                    <td className="formatted">
                      {row.formatted || "Needs review"}
                    </td>
                    <td>
                      <button
                        className="join-button join-first-word-button"
                        type="button"
                        title="Move only the first word of the middle name into the first name for this row"
                        disabled={!row.middle}
                        onClick={(event) => {
                          event.stopPropagation();
                          joinFirstMiddleWordWithFirst(row.id);
                        }}
                      >
                        ←
                      </button>
                      <button
                        className="join-button move-first-to-middle-button"
                        type="button"
                        title="Move the last word of the first name into the beginning of the middle name for this row"
                        disabled={!row.first || !row.first.includes(" ")}
                        onClick={(event) => {
                          event.stopPropagation();
                          moveLastFirstWordToMiddle(row.id);
                        }}
                      >
                        →
                      </button>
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
