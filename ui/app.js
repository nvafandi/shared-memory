(() => {
  "use strict";

  const CARD_WIDTH = 260;
  const HEADER_H = 30;
  const ROW_H = 23;
  const FOOTER_H = 29;
  const COLLAPSED_FOOTER_H = 24;
  const LR_X_GAP = 120;
  const LR_Y_GAP = 22;
  const TB_X_GAP = 28;
  const TB_Y_GAP = 86;
  const SCHEMA_THRESHOLD = 4;
  const API_KEY_STORAGE = "shared_memory_api_key";
  const API_URL_STORAGE = "shared_memory_api_url";

  const state = {
    apiKey: localStorage.getItem(API_KEY_STORAGE) || "dev-test-key-123",
    apiUrl: localStorage.getItem(API_URL_STORAGE) || "",
    sourceMode: "redis", // "redis" | "sample" | "custom"
    groupMode: "tree",   // "tree" | "flat"
    pattern: "*",
    autoRefresh: true,
    refreshTimer: null,
    lastEntries: [],
    redisMetaByPath: new Map(),
    redisStats: null,
    json: {},
    lineMap: new Map(),
    lineObjects: [],
    collapsedPaths: new Set(),
    expandedSchemas: new Set(),
    selectedNodeId: null,
    direction: "LR", // "LR" | "TB"
    transform: { x: 48, y: 48, scale: 1 },
    layout: { nodes: [], edges: [], nodeById: new Map(), width: 0, height: 0 },
    searchQuery: "",
    searchMatches: [],
    searchIndex: -1,
    isEditing: false,
    isFullView: false,
    hasAutoFittedInitial: false
  };

  // ===== DOM References ====
  const el = {
    connBadge: document.getElementById("connBadge"),
    autoRefreshBtn: document.getElementById("autoRefreshBtn"),
    autoRefreshDot: document.getElementById("autoRefreshDot"),
    autoRefreshLabel: document.getElementById("autoRefreshLabel"),
    apiKeyBtn: document.getElementById("apiKeyBtn"),
    apiKeyInput: document.getElementById("apiKeyInput"),
    closeAuthBtn: document.getElementById("closeAuthBtn"),
    sourceModeBadge: document.getElementById("sourceModeBadge"),
    graphStatsBadge: document.getElementById("graphStatsBadge"),
    foldedBadge: document.getElementById("foldedBadge"),
    patternInput: document.getElementById("patternInput"),
    patternPreset: document.getElementById("patternPreset"),
    groupTreeBtn: document.getElementById("groupTreeBtn"),
    groupFlatBtn: document.getElementById("groupFlatBtn"),
    workspaceShell: document.getElementById("workspaceShell"),
    splitWorkspace: document.getElementById("splitWorkspace"),
    sourcePane: document.getElementById("sourcePane"),
    graphPane: document.getElementById("graphPane"),
    jsonViewer: document.getElementById("jsonViewer"),
    jsonEditorWrap: document.getElementById("jsonEditorWrap"),
    jsonEditor: document.getElementById("jsonEditor"),
    jsonEditorError: document.getElementById("jsonEditorError"),
    formatEditorBtn: document.getElementById("formatEditorBtn"),
    applyEditorBtn: document.getElementById("applyEditorBtn"),
    loadRedisBtn: document.getElementById("loadRedisBtn"),
    fullViewBtn: document.getElementById("fullViewBtn"),
    pathBar: document.getElementById("pathBar"),
    helpText: document.getElementById("helpText"),
    authPanel: document.getElementById("authPanel"),
    authForm: document.getElementById("authForm"),
    authSubtitle: document.getElementById("authSubtitle"),
    configBtn: document.getElementById("configBtn"),
    configPanel: document.getElementById("configPanel"),
    closeConfigBtn: document.getElementById("closeConfigBtn"),
    configForm: document.getElementById("configForm"),
    configApiUrl: document.getElementById("configApiUrl"),
    configApiKey: document.getElementById("configApiKey"),
    redisStatsText: document.getElementById("redisStatsText"),
    connStatus: document.getElementById("connStatus"),
    searchInput: document.getElementById("searchInput"),
    searchPrevBtn: document.getElementById("searchPrevBtn"),
    searchNextBtn: document.getElementById("searchNextBtn"),
    searchClearBtn: document.getElementById("searchClearBtn"),
    searchCount: document.getElementById("searchCount"),
    dirLrBtn: document.getElementById("dirLrBtn"),
    dirTbBtn: document.getElementById("dirTbBtn"),
    graphViewport: document.getElementById("graphViewport"),
    nodesLayer: document.getElementById("nodesLayer"),
    edgesLayer: document.getElementById("edgesLayer"),
    zoomInBtn: document.getElementById("zoomInBtn"),
    zoomOutBtn: document.getElementById("zoomOutBtn"),
    fitViewBtn: document.getElementById("fitViewBtn"),
    refreshTopBtn: document.getElementById("refreshTopBtn"),
    graphStats: document.getElementById("graphStats"),
    graphCanvas: document.getElementById("graphCanvas"),
    graphSvg: document.getElementById("graphSvg"),
    canvasControls: document.getElementById("canvasControls"),
  };

  // ===== Helpers ====
  function escapeXml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
  }

  function truncateText(t, max) {
    if (t.length <= max) return t;
    return t.slice(0, max - 1) + "…";
  }

  function formatCoverage(cov) {
    if (cov === "100%") return "100%";
    const n = Number(cov.replace("%", ""));
    return Number.isInteger(n) ? cov : Number(n).toFixed(1) + "%";
  }

  function getTypeColor(type) {
    if (type === "string") return "#BBF7D0";
    if (type === "number") return "#BAE6FD";
    if (type === "boolean") return "#E9D5FF";
    if (type === "null") return "#FED7AA";
    return "#FFFFFF";
  }

  function getSchemaColor(type) {
    if (type === "string") return "#BBF7D0";
    if (type === "number") return "#BAE6FD";
    if (type === "boolean") return "#E9D5FF";
    if (type === "null") return "#FED7AA";
    return "#BBF7D0";
  }

  // ===== Connection Status ====
  function setStatus(text, className) {
    el.connBadge.textContent = text;
    el.connBadge.className = "status-pill " + className;
  }

  function setAutoRefreshUi(on) {
    el.autoRefreshDot.classList.toggle("paused", !on);
    el.autoRefreshLabel.textContent = on ? "Live 5s" : "Paused";
  }

  // ===== Redis Fetch ====
  async function fetchRedisMemory({ isManual = false } = {}) {
    if (state.isEditing) return false;
    const pattern = state.pattern;

    try {
      setStatus("LOADING", "status-warn");
      // Use custom API endpoint with x-api-key when configured, otherwise public endpoint
      let fetchUrl = `/api/memory-graph-public?pattern=${encodeURIComponent(pattern)}&limit=100`;
      const fetchOpts = {};
      if (state.apiUrl) {
        fetchUrl = `${state.apiUrl}?pattern=${encodeURIComponent(pattern)}&limit=100`;
        if (state.apiKey && state.apiKey !== "dev-test-key-123") {
          fetchOpts.headers = { "x-api-key": state.apiKey };
        }
      }
      const res = await fetch(fetchUrl, fetchOpts);
      if (!res.ok) {
        if (isManual) {
          setStatus("ERROR", "status-error");
          el.redisStatsText.textContent = `Failed: HTTP ${res.status}`;
        }
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      if (!data.ok) throw new Error("API returned ok=false");
      const entries = data.entries || [];
      const merged = {};
      const metaByPath = new Map();
      for (const e of entries) {
        try {
          const parsed = typeof e.value === "string" ? JSON.parse(e.value) : e.value;
          const path = e.key.replace(/^shared_memory:/, "");
          merged[path] = parsed;
          metaByPath.set(path, { ttl: e.ttl, type: e.type, key: e.key });
        } catch (_) {
          // skip unparsable
        }
      }
      state.lastEntries = entries;
      state.redisMetaByPath = metaByPath;
      state.redisStats = { usedMemory: data.usedMemoryHuman, totalKeys: data.totalKeysInDb, matchedKeys: data.matchedKeys };
      if (isManual || Object.keys(state.json).length === 0) {
        setStatus("LIVE REDIS", "status-ok");
        el.redisStatsText.textContent = `${data.matchedKeys} keys · ${data.usedMemoryHuman} · updated ${new Date(data.fetchedAt).toLocaleTimeString()}`;
      }
      state.collapsedPaths.clear();
      state.expandedSchemas.clear();
      state.selectedNodeId = "$";
      setJsonDocument(merged, "redis", metaByPath, { fit: true });
      return true;
    } catch (err) {
      if (isManual) {
        setStatus("ERROR", "status-error");
        el.redisStatsText.textContent = `Failed: ${err.message}`;
      }
      return false;
    }
  }

  // ===== Build Tree from JSON ====
  function buildTree(json, metaByPath) {
    const nodes = [];
    const edges = [];
    const nodeById = new Map();
    const childrenMap = new Map();
    const expandedSchemas = new Set();
    const collapsedPaths = state.collapsedPaths;

    function addNode(id, title, kind, parentId, path, depth = 0) {
      const meta = metaByPath.get(path);
      const countBadge = meta ? (meta.ttl > 0 ? "TTL ${meta.ttl}s" : "persist") : "";
      nodes.push({
        id, title, kind, parentId, path, depth,
        rows: [],
        collapsed: collapsedPaths.has(id) && id !== "$",
        canCollapse: false,
        countBadge
      });
      nodeById.set(id, nodes[nodes.length - 1]);
      if (parentId) {
        edges.push({ source: parentId, target: id, label: id.replace(parentId === "$" ? "" : parentId + "/", ""), isArrayEdge: false });
      }
      return nodes.length - 1;
    }

    function walk(obj, parentId, path, depth) {
      if (obj === null) {
        addNode(path, "null", "null", parentId, path, depth);
        return;
      }
      const type = Array.isArray(obj) ? "array" : typeof obj;
      if (type !== "object") {
        addNode(path, String(obj), type, parentId, path, depth);
        return;
      }
      const keys = Object.keys(obj);
      const isUniformArray = Array.isArray(obj) && keys.length > 0 && keys.every(k => typeof obj[k] === "object" && obj[k] !== null && !Array.isArray(obj[k]));
      const id = path;
      const kind = Array.isArray(obj) ? "array" : isUniformArray ? "schema" : "object";
      const nodeIdx = addNode(id, Array.isArray(obj) ? "[]": "{}", kind, parentId, path, depth);
      const node = nodes[nodeIdx];
      node.canCollapse = keys.length > 0;
      for (const k of keys) {
        const childPath = path === "$" ? k : path + "/" + k;
        walk(obj[k], id, childPath, depth + 1);
      }
      if (isUniformArray) {
        expandedSchemas.add(id);
        const sample = obj[0];
        const schemaKeys = Object.keys(sample);
        for (const sk of schemaKeys) {
          const types = new Set(obj.map(o => Array.isArray(o[sk]) ? "array" : typeof o[sk]));
          const typeStr = types.size === 1 ? types.values().next().value : "mixed";
          const coverage = Math.round((obj.filter(o => o.hasOwnProperty(sk)).length / obj.length) * 100) + "%";
          node.rows.push({ keyDisplay: sk, valueType: "schema_field", schemaType: typeStr, coverage, childCountBadge: null });
        }
      } else {
        for (const k of keys) {
          const childPath = path === "$" ? k : path + "/" + k;
          const childMeta = metaByPath.get(childPath);
          const val = obj[k];
          if (Array.isArray(val)) {
            node.rows.push({ keyDisplay: k, valueType: "array", childCountBadge: val.length + " items", schemaType: null, coverage: null });
          } else if (val !== null && typeof val === "object") {
            node.rows.push({ keyDisplay: k, valueType: "object", childCountBadge: Object.keys(val).length + " keys", schemaType: null, coverage: null });
          } else {
            node.rows.push({ keyDisplay: k, valueType: typeof val, childCountBadge: null, schemaType: null, coverage: null });
          }
        }
      }
    }

    walk(json, null, "$", 0);
    state.canExpandSchemas = expandedSchemas;
    return { nodes, edges, nodeById };
  }

  // ===== Layout (LR / TB) ====
  function layoutTree(nodes, direction) {
    const nodeById = new Map(nodes.map(n => [n.id, n]));
    const childrenMap = new Map();
    for (const n of nodes) {
      if (n.parentId) {
        if (!childrenMap.has(n.parentId)) childrenMap.set(n.parentId, []);
        childrenMap.get(n.parentId).push(n);
      }
    }
    for (const list of childrenMap.values()) {
      list.sort((a, b) => a.title.localeCompare(b.title));
    }
    const X_GAP = direction === "LR" ? LR_X_GAP : TB_X_GAP;
    const Y_GAP = direction === "LR" ? LR_Y_GAP : TB_Y_GAP;
    const X_START = 48;
    const Y_START = 48;

    function layoutNode(node, x, y) {
      if (node.collapsed || node.children?.length === 0) return;
      const childX = node.x + X_GAP;
      const childY = node.y;
      for (const child of node.children) {
        layoutNode(child, childX, childY);
        childY += CARD_WIDTH + Y_GAP;
      }
    }

    const root = nodeById.get("$");
    layoutNode(root, X_START, Y_START);

    let maxX = 0, maxY = 0;
    for (const n of nodes) {
      maxX = Math.max(maxX, n.x + CARD_WIDTH);
      maxY = Math.max(maxY, n.y + HEADER_H + node.rows.length * ROW_H + FOOTER_H);
    }
    return { nodes, edges: [], nodeById, width: maxX + 48, height: maxY + 48 };
  }

  // ===== Render JSON Viewer ====
  function renderJsonViewer(json) {
    let html = "";
    let lineNum = 1;
    const lineObjects = [];
    const lineMap = new Map();

    function formatValue(v, path, depth = 0) {
      const indent = "  ".repeat(depth);
      if (v === null) return { html: '<span class="json-null">null</span>', lines: 1 };
      if (Array.isArray(v)) {
        if (v.length === 0) return { html: '<span class="json-bracket">[]</span>', lines: 1 };
        let inner = v.map((item, i) => formatValue(item, path + "[" + i + "]", depth + 1)).join(",\n");
        return { html: '<span class="json-bracket">[\\n' + indent + inner + '\\n' + indent + ']</span>', lines: v.length + 2 };
      }
      if (typeof v === "object") {
        const keys = Object.keys(v);
        if (keys.length === 0) return { html: '<span class="json-bracket">{}</span>', lines: 1 };
        let inner = keys.map(k => {
          const childPath = path === "$" ? k : path + "/" + k;
          const child = formatValue(v[k], childPath, depth + 1);
          return indent + '  <span class="json-key">"' + escapeXml(k) + '"</span>: ' + child.html;
        }).join(",\n");
        return { html: '{\\n' + indent + inner + '\\n' + indent + '}', lines: keys.length + 2 };
      }
      if (typeof v === "string") return { html: '<span class="json-string">"' + escapeXml(v) + '"</span>', lines: 1 };
      if (typeof v === "number") return { html: '<span class="json-number">' + v + '</span>', lines: 1 };
      if (typeof v === "boolean") return { html: '<span class="json-bool">' + v + '</span>', lines: 1 };
      return { html: '<span class="json-null">' + v + '</span>', lines: 1 };
    }

    const root = formatValue(json, "$");
    const lines = root.html.split("\n");
    html = lines.map(l => '<div class="json-line" data-line="' + lineNum++ + '">' + l + '</div>').join("");
    el.jsonViewer.innerHTML = html;
    state.lineObjects = lineObjects;
    state.lineMap = lineMap;
  }

  // ===== Render Source Pane ====
  function renderSource(json, sourceMode, metaByPath) {
    state.json = json;
    state.sourceMode = sourceMode;
    el.sourceModeBadge.textContent = sourceMode.toUpperCase();
    renderJsonViewer(json);
  }

  // ===== Set JSON Document ====
  function setJsonDocument(json, sourceMode, metaByPath, { fit = false } = {}) {
    renderSource(json, sourceMode, metaByPath);
    const layout = buildTree(json, metaByPath);
    state.layout = layoutTree(layout.nodes, state.direction);
    renderGraphOnly();
    if (fit) fitView();
  }

  // ===== Graph Rendering ====
  function computeEdgeGeometry(edge, nodeById, direction) {
    const source = nodeById.get(edge.source);
    const target = nodeById.get(edge.target);
    if (!source || !target) return null;

    const sx = source.x + CARD_WIDTH;
    const sy = source.y + HEADER_H / 2;
    const tx = target.x;
    const ty = target.y + HEADER_H / 2;

    if (direction === "TB") {
      const sx2 = source.x + CARD_WIDTH / 2;
      const sy2 = source.y + HEADER_H + source.rows.length * ROW_H + FOOTER_H;
      const tx2 = target.x + CARD_WIDTH / 2;
      const ty2 = target.y;
      const mx = sx2;
      const my = (sy2 + ty2) / 2;
      return {
        d: `M ${sx2} ${sy2} C ${mx} ${my} ${mx} ${my} ${tx2} ${ty2}`,
        labelX: mx,
        labelY: my
      };
    }

    const mx = (sx + tx) / 2;
    return {
      d: `M ${sx} ${sy} C ${mx} ${sy} ${mx} ${ty} ${tx} ${ty}`,
      labelX: mx,
      labelY: (sy + ty) / 2
    };
  }

  function highlightSourceLineForNode(nodeId, scroll = true) {
    if (!nodeId) {
      document.querySelectorAll(".json-line.highlight").forEach(el => el.classList.remove("highlight"));
      return;
    }
    const node = state.layout.nodeById.get(nodeId);
    if (!node) return;
    document.querySelectorAll(".json-line.highlight").forEach(el => el.classList.remove("highlight"));
    const target = document.querySelector('.json-line[data-path="' + node.path + '"]');
    if (target) {
      target.classList.add("highlight");
      if (scroll) target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function focusNode(nodeId) {
    const node = state.layout.nodeById.get(nodeId);
    if (!node) return;
    const { x, y } = node;
    const { scale } = state.transform;
    const vx = el.graphViewport.clientWidth / 2;
    const vy = el.graphViewport.clientHeight / 2;
    state.transform = { x: vx - x * scale, y: vy - y * scale, scale };
    applyTransform();
  }

  function applyTransform() {
    const { x, y, scale } = state.transform;
    el.nodesLayer.style.transform = "translate(" + x + "px, " + y + "px) scale(" + scale + ")";
    el.edgesLayer.style.transform = "translate(" + x + "px, " + y + "px) scale(" + scale + ")";
  }

  function zoomBy(factor, cx, cy) {
    const oldScale = state.transform.scale;
    const newScale = Math.min(Math.max(oldScale * factor, 0.15), 3);
    const { x, y } = state.transform;
    const k = newScale / oldScale;
    const vx = el.graphViewport.clientWidth / 2;
    const vy = el.graphViewport.clientHeight / 2;
    state.transform.x = vx - k * (vx - x);
    state.transform.y = vy - k * (vy - y);
    state.transform.scale = newScale;
    applyTransform();
  }

  function fitView() {
    const { nodes, width, height } = state.layout;
    if (nodes.length === 0) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + CARD_WIDTH);
      maxY = Math.max(maxY, n.y + HEADER_H + node.rows.length * ROW_H + FOOTER_H);
    }
    const pad = 48;
    const contentW = maxX - minX + pad * 2;
    const contentH = maxY - minY + pad * 2;
    const vw = el.graphViewport.clientWidth;
    const vh = el.graphViewport.clientHeight;
    const scale = Math.min(vw / contentW, vh / contentH, 1.2);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    state.transform = { x: vw / 2 - cx * scale, y: vh / 2 - cy * scale, scale };
    applyTransform();
  }

  function renderGraphOnly() {
    const { nodes, edges, nodeById, width, height } = state.layout;
    el.graphSvg.setAttribute("width", width);
    el.graphSvg.setAttribute("height", height);
    el.nodesLayer.innerHTML = "";
    el.edgesLayer.innerHTML = "";

    // Arrowhead marker (jsonigraph-style)
    if (!el.graphSvg.querySelector("defs")) {
      const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
      const marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
      marker.setAttribute("id", "arrowhead");
      marker.setAttribute("viewBox", "0 0 10 10");
      marker.setAttribute("refX", "9");
      marker.setAttribute("refY", "5");
      marker.setAttribute("markerWidth", "6");
      marker.setAttribute("markerHeight", "6");
      marker.setAttribute("orient", "auto-start-reverse");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "M 0 0 L 10 5 L 0 10 z");
      path.setAttribute("fill", "#1E1B2E");
      marker.appendChild(path);
      defs.appendChild(marker);
      el.graphSvg.insertBefore(defs, el.graphSvg.firstChild);
    }

    // Edges
    for (const edge of edges) {
      const geom = computeEdgeGeometry(edge, nodeById, state.direction);
      if (!geom) continue;
      const dash = state.selectedNodeId === edge.target ? ' stroke-dasharray="6 4"' : "";
      const pillFill = state.selectedNodeId === edge.target ? "#FEF08A" : edge.isArrayEdge ? "#E9D5FF" : "#FFFFFF";
      const labelStr = truncateText(edge.label, 18);
      const pillW = Math.max(24, labelStr.length * 7.2 + 14);
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", geom.d);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", "#1E1B2E");
      path.setAttribute("stroke-width", "2.5");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("marker-end", "url(#arrowhead)");
      if (dash) path.setAttribute("stroke-dasharray", "6 4");
      el.edgesLayer.appendChild(path);
      const pill = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      pill.setAttribute("x", geom.labelX - pillW / 2);
      pill.setAttribute("y", geom.labelY - 10);
      pill.setAttribute("width", pillW);
      pill.setAttribute("height", "20");
      pill.setAttribute("rx", "4");
      pill.setAttribute("fill", pillFill);
      pill.setAttribute("stroke", "#1E1B2E");
      pill.setAttribute("stroke-width", "1.4");
      el.edgesLayer.appendChild(pill);
      const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.setAttribute("x", geom.labelX);
      label.setAttribute("y", geom.labelY + 4);
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("font-family", "monospace");
      label.setAttribute("font-size", "11");
      label.setAttribute("font-weight", "800");
      label.setAttribute("fill", "#111827");
      label.textContent = labelStr;
      el.edgesLayer.appendChild(label);
    }

    // Nodes
    for (const node of nodes) {
      if (node.id !== "$" && node.collapsed) continue;
      const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      g.classList.add("json-node");
      g.dataset.nodeId = node.id;

      // Shadow
      const shadow = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      shadow.setAttribute("x", node.x + 3);
      shadow.setAttribute("y", node.y + 3);
      shadow.setAttribute("width", CARD_WIDTH);
      shadow.setAttribute("height", HEADER_H + node.rows.length * ROW_H + FOOTER_H);
      shadow.setAttribute("rx", "12");
      shadow.setAttribute("fill", "#000000");
      g.appendChild(shadow);

      // Card body
      const card = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      card.setAttribute("x", node.x);
      card.setAttribute("y", node.y);
      card.setAttribute("width", CARD_WIDTH);
      card.setAttribute("height", HEADER_H + node.rows.length * ROW_H + FOOTER_H);
      card.setAttribute("rx", "12");
      card.setAttribute("fill", "#FFFFFF");
      card.setAttribute("stroke", "#000000");
      card.setAttribute("stroke-width", "2");
      g.appendChild(card);

      // Header
      const headerFill = state.selectedNodeId === node.id
        ? "#FEF08A"
        : node.kind === "root"
          ? "#BAE6FD"
          : node.kind === "array" || node.kind === "schema"
            ? "#E9D5FF"
            : "#FFFFFF";
      const header = document.createElementNS("http://www.w3.org/2000/svg", "path");
      header.setAttribute("d", "M " + (node.x + 1) + " " + (node.y + HEADER_H) + " L " + (node.x + 1) + " " + (node.y + 11) + " Q " + (node.x + 1) + " " + (node.y + 1) + " " + (node.x + 11) + " " + (node.y + 1) + " L " + (node.x + CARD_WIDTH - 11) + " " + (node.y + 1) + " Q " + (node.x + CARD_WIDTH - 1) + " " + (node.y + 1) + " " + (node.x + CARD_WIDTH - 1) + " " + (node.y + 11) + " L " + (node.x + CARD_WIDTH - 1) + " " + (node.y + HEADER_H) + " Z");
      header.setAttribute("fill", headerFill);
      g.appendChild(header);
      const headerLine = document.createElementNS("http://www.w3.org/2000/svg", "line");
      headerLine.setAttribute("x1", node.x);
      headerLine.setAttribute("y1", node.y + HEADER_H);
      headerLine.setAttribute("x2", node.x + CARD_WIDTH);
      headerLine.setAttribute("y2", node.y + HEADER_H);
      headerLine.setAttribute("stroke", "#000000");
      headerLine.setAttribute("stroke-width", "2");
      g.appendChild(headerLine);

      // Header text
      const title = document.createElementNS("http://www.w3.org/2000/svg", "text");
      title.setAttribute("x", node.x + 10);
      title.setAttribute("y", node.y + 19);
      title.setAttribute("font-family", "monospace");
      title.setAttribute("font-size", "11.5");
      title.setAttribute("font-weight", "800");
      title.setAttribute("fill", "#111827");
      title.textContent = truncateText(node.title, 22);
      g.appendChild(title);

      // Badge
      const badge = document.createElementNS("http://www.w3.org/2000/svg", "text");
      badge.setAttribute("x", node.x + CARD_WIDTH - 10);
      badge.setAttribute("y", node.y + 19);
      badge.setAttribute("text-anchor", "end");
      badge.setAttribute("font-family", "monospace");
      badge.setAttribute("font-size", "10.5");
      badge.setAttribute("font-weight", "800");
      badge.setAttribute("fill", "#111827");
      badge.textContent = node.countBadge;
      g.appendChild(badge);

      // Rows
      let rowY = node.y + HEADER_H;
      for (const row of node.rows) {
        if (row.kind === "empty") {
          const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
          t.setAttribute("x", node.x + 10);
          t.setAttribute("y", rowY + 16);
          t.setAttribute("font-family", "monospace");
          t.setAttribute("font-size", "11");
          t.setAttribute("font-weight", "700");
          t.setAttribute("fill", "#52525B");
          t.textContent = row.displayValue;
          g.appendChild(t);
        } else {
          const pillTextContent = row.childCountBadge ? row.childCountBadge : row.valueType;
          const pw = Math.min(130, Math.max(26, pillTextContent.length * 6.5 + 10));
          const pill = document.createElementNS("http://www.w3.org/2000/svg", "rect");
          pill.setAttribute("x", node.x + CARD_WIDTH - pw - 8);
          pill.setAttribute("y", rowY + 3);
          pill.setAttribute("width", pw);
          pill.setAttribute("height", "17");
          pill.setAttribute("rx", "4");
          pill.setAttribute("fill", row.valueType === "string" ? "#BBF7D0" : row.valueType === "number" ? "#BAE6FD" : row.valueType === "boolean" ? "#E9D5FF" : row.valueType === "null" ? "#FED7AA" : "#FFFFFF");
          g.appendChild(pill);
          const pillText = document.createElementNS("http://www.w3.org/2000/svg", "text");
          pillText.setAttribute("x", node.x + CARD_WIDTH - 13);
          pillText.setAttribute("y", rowY + 15);
          pillText.setAttribute("text-anchor", "end");
          pillText.setAttribute("font-family", "monospace");
          pillText.setAttribute("font-size", "10.5");
          pillText.setAttribute("font-weight", "700");
          pillText.setAttribute("fill", "#111827");
          pillText.textContent = pillTextContent;
          g.appendChild(pillText);
        }
        rowY += ROW_H;
      }

      // Collapse indicator
      if (node.canCollapse && node.id !== "$") {
        const foldBtn = document.createElementNS("http://www.w3.org/2000/svg", "g");
        foldBtn.dataset.collapseId = node.id;
        foldBtn.style.cursor = "pointer";
        const foldX = node.x + CARD_WIDTH - 22;
        const foldY = node.y + 8;
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", foldX - 6);
        rect.setAttribute("y", foldY - 6);
        rect.setAttribute("width", "20");
        rect.setAttribute("height", "20");
        rect.setAttribute("fill", node.collapsed ? "#FEF08A" : "#E5E7EB");
        rect.setAttribute("rx", "4");
        foldBtn.appendChild(rect);
        const txt = document.createElementNS("http://www.w3.org/2000/svg", "text");
        txt.setAttribute("x", foldX + 4);
        txt.setAttribute("y", foldY + 5);
        txt.setAttribute("text-anchor", "middle");
        txt.setAttribute("font-family", "monospace");
        txt.setAttribute("font-size", "11");
        txt.setAttribute("font-weight", "800");
        txt.setAttribute("fill", "#111827");
        txt.textContent = node.collapsed ? "+" : "-";
        foldBtn.appendChild(txt);
        g.appendChild(foldBtn);
      }

      // Schema expand
      if (state.canExpandSchemas.has(node.id)) {
        const expBtn = document.createElementNS("http://www.w3.org/2000/svg", "g");
        expBtn.dataset.schemaExpand = node.id;
        expBtn.style.cursor = "pointer";
        const ex = node.x + 8;
        const ey = node.y + HEADER_H + node.rows.length * ROW_H + 8;
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", ex - 4);
        rect.setAttribute("y", ey - 4);
        rect.setAttribute("width", "24");
        rect.setAttribute("height", "24");
        rect.setAttribute("fill", state.expandedSchemas.has(node.id) ? "#FEF08A" : "#E5E7EB");
        rect.setAttribute("rx", "4");
        expBtn.appendChild(rect);
        const txt = document.createElementNS("http://www.w3.org/2000/svg", "text");
        txt.setAttribute("x", ex + 8);
        txt.setAttribute("y", ey + 5);
        txt.setAttribute("text-anchor", "middle");
        txt.setAttribute("font-family", "monospace");
        txt.setAttribute("font-size", "11");
        txt.setAttribute("font-weight", "800");
        txt.setAttribute("fill", "#111827");
        txt.textContent = state.expandedSchemas.has(node.id) ? "-" : "+";
        expBtn.appendChild(txt);
        g.appendChild(expBtn);
      }

      // Schema fold
      if (state.expandedSchemas.has(node.id)) {
        const foldBtn = document.createElementNS("http://www.w3.org/2000/svg", "g");
        foldBtn.dataset.schemaFold = node.id;
        foldBtn.style.cursor = "pointer";
        const ex = node.x + 8;
        const ey = node.y + HEADER_H + node.rows.length * ROW_H + 8;
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", ex - 4);
        rect.setAttribute("y", ey - 4);
        rect.setAttribute("width", "24");
        rect.setAttribute("height", "24");
        rect.setAttribute("fill", "#FEF08A");
        rect.setAttribute("rx", "4");
        foldBtn.appendChild(rect);
        const txt = document.createElementNS("http://www.w3.org/2000/svg", "text");
        txt.setAttribute("x", ex + 8);
        txt.setAttribute("y", ey + 5);
        txt.setAttribute("text-anchor", "middle");
        txt.setAttribute("font-family", "monospace");
        txt.setAttribute("font-size", "11");
        txt.setAttribute("font-weight", "800");
        txt.setAttribute("fill", "#111827");
        txt.textContent = state.expandedSchemas.has(node.id) ? "-" : "+";
        foldBtn.appendChild(txt);
        g.appendChild(foldBtn);
      }

      // Ref links
      for (const row of node.rows) {
        if (row.kind === "schema_field" || row.valueType === "object" || row.valueType === "array") {
          const refBtn = document.createElementNS("http://www.w3.org/2000/svg", "g");
          refBtn.dataset.targetId = row.childPath || "";
          refBtn.style.cursor = "pointer";
        }
      }

      el.nodesLayer.appendChild(g);
    }

    // Stats
    const visibleNodes = nodes.filter(n => n.id === "$" || !n.collapsed).length;
    el.graphStats.textContent = visibleNodes + " nodes · " + edges.length + " links";

  }
    // ===== Event Wiring ====
    function wireEvents() {
      // ==== SEARCH ====
      function search(jsonData, query) {
        const results = [];
        const searchRegex = new RegExp(query, "i");

        function searchInPath(path, node) {
          if (node === null) return [];
          const matches = [];
          const parts = path.split("/");
          const lastPart = parts[parts.length - 1];
          const fullPath = parts.join("/");

          if (jsonData[path] !== null && jsonData[path] !== undefined) {
            const value = jsonData[path];
            if (typeof value === "string" && jsonData[path].indexOf(query) !== -1) {
              results.push(path);
            } else if (typeof value === "object" && value !== null) {
              for (const key of Object.keys(value)) {
                const newPath = path + "/" + key;
                const matches = searchInPath(newPath, value);
                results.push(...matches);
              }
            }
          }

          if (searchRegex.test(lastPart)) {
            results.push(path);
          }

          return results;
        }

        function searchInObject(obj, path = "$") {
          const matches = [];
          for (const key of Object.keys(obj)) {
            const newPath = path + (path === "$" ? "" : "/") + key;
            const matches = searchInPath(newPath, jsonData[newPath]);
            results.push(...matches);
          }
          return matches;
        }

        function searchInArray(array, path = "$") {
          const matches = [];
          for (let i = 0; i < array.length; i++) {
            const item = array[i];
            if (typeof item === "object" && item !== null) {
              const matches = searchInPath(`${path}/${i}`, array[i]);
              results.push(...matches);
            } else {
              const matches = searchInPath(path, array[i]);
              results.push(...matches);
            }
          }
          return matches;
        }

        function searchInObjectRecursive(obj, path = "$") {
          const results = [];
          for (const key of Object.keys(obj)) {
            const newPath = path + (path === "$" ? "" : "/") + key;
            const matches = searchInPath(newPath, obj[key]);
            results.push(...matches);
          }
          return results;
        }

        if (Array.isArray(jsonData)) {
          return searchInArray(jsonData, "$");
        } else if (typeof jsonData === "object" && jsonData !== null) {
          return searchInObjectRecursive(jsonData, "$");
        }

        return [];
      }

      function updateSearchUi() {
        const count = state.searchMatches.length;
        el.searchCount.textContent = count > 0 ? `${state.searchIndex + 1}/${count}` : "0/0";
        el.searchCount.classList.toggle("hidden", count === 0);
        el.searchPrevBtn.classList.toggle("hidden", count === 0);
        el.searchNextBtn.classList.toggle("hidden", count === 0);
        el.searchClearBtn.classList.toggle("hidden", count === 0);

        // Highlight current match in JSON viewer
        document.querySelectorAll(".json-line.search-match").forEach(el => el.classList.remove("search-match"));
        if (state.searchIndex >= 0 && state.searchIndex < state.searchMatches.length) {
          const matchPath = state.searchMatches[state.searchIndex];
          const target = document.querySelector('.json-line[data-path="' + matchPath + '"]');
          if (target) {
            target.classList.add("search-match");
            target.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        }
      }

      function stepSearch(delta) {
        if (state.searchMatches.length === 0) return;
        state.searchIndex = (state.searchIndex + delta + state.searchMatches.length) % state.searchMatches.length;
        updateSearchUi();
      }

      // Auth
      el.authForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        state.apiKey = el.apiKeyInput.value.trim();
        if (state.apiKey) localStorage.setItem(API_KEY_STORAGE, state.apiKey);
        else localStorage.removeItem(API_KEY_STORAGE);
        state.sourceMode = "redis";
        await fetchRedisMemory({ isManual: true });
      });
      el.closeAuthBtn.addEventListener("click", () => {
        el.authPanel.classList.add("hidden");
      });

      // Config panel
      el.configBtn.addEventListener("click", () => {
        el.configPanel.classList.remove("hidden");
      });
      el.closeConfigBtn.addEventListener("click", () => {
        el.configPanel.classList.add("hidden");
      });
      el.configForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        state.apiUrl = el.configApiUrl.value.trim();
        state.apiKey = el.configApiKey.value.trim();
        if (state.apiUrl) localStorage.setItem(API_URL_STORAGE, state.apiUrl);
        else localStorage.removeItem(API_URL_STORAGE);
        if (state.apiKey) localStorage.setItem(API_KEY_STORAGE, state.apiKey);
        else localStorage.removeItem(API_KEY_STORAGE);
        el.configPanel.classList.add("hidden");
        state.sourceMode = "redis";
        await fetchRedisMemory({ isManual: true });
      });

      // Top controls
      el.refreshTopBtn.addEventListener("click", () => {
        state.sourceMode = "redis";
        fetchRedisMemory({ isManual: true });
      });
      el.autoRefreshBtn.addEventListener("click", () => {
        state.autoRefresh = !state.autoRefresh;
        el.autoRefreshDot.classList.toggle("paused", !state.autoRefresh);
        el.autoRefreshLabel.textContent = state.autoRefresh ? "Live 5s" : "Paused";
      });

      // Pattern & Grouping
      el.patternPreset.addEventListener("change", () => {
        el.patternInput.value = el.patternPreset.value;
        if (state.sourceMode === "redis") fetchRedisMemory({ isManual: true });
      });
      el.patternInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          state.sourceMode = "redis";
          fetchRedisMemory({ isManual: true });
        }
      });

      // Source JSON Header Actions
      el.loadRedisBtn.addEventListener("click", () => {
        state.sourceMode = "redis";
        fetchRedisMemory({ isManual: true });
      });

      function enterEditMode() {
        state.isEditing = true;
        el.jsonEditor.value = JSON.stringify(state.json, null, 2);
        el.jsonEditorError.textContent = "";
        el.jsonViewer.classList.add("hidden");
        el.jsonEditorWrap.classList.remove("hidden");
      }

      function exitEditMode() {
        state.isEditing = false;
        el.jsonViewer.classList.remove("hidden");
        el.jsonEditorWrap.classList.add("hidden");
      }

      el.formatEditorBtn.addEventListener("click", () => {
        try {
          el.jsonEditor.value = JSON.stringify(JSON.parse(el.jsonEditor.value), null, 2);
          el.jsonEditorError.textContent = "";
        } catch (err) {
          el.jsonEditorError.textContent = err.message;
        }
      });
      el.applyEditorBtn.addEventListener("click", () => {
        try {
          const parsed = JSON.parse(el.jsonEditor.value);
          exitEditMode();
          state.collapsedPaths.clear();
          state.expandedSchemas.clear();
          state.selectedNodeId = "$";
          setJsonDocument(parsed, "custom", new Map(), { fit: true });
        } catch (err) {
          el.jsonEditorError.textContent = err.message;
        }
      });

      // Path Bar Breadcrumb Jump
      el.pathBar.addEventListener("click", (e) => {
        const crumb = e.target.closest("[data-jump-id]");
        if (!crumb) return;
        const targetId = crumb.getAttribute("data-jump-id");
        if (state.layout.nodeById.has(targetId)) {
          state.selectedNodeId = targetId;
          renderGraphOnly();
          highlightSourceLineForNode(targetId);
          focusNode(targetId);
        }
      });

      // Search
      el.searchInput.addEventListener("input", () => {
        state.searchQuery = el.searchInput.value.trim();
        state.searchMatches = search(state.json, state.searchQuery);
        state.searchIndex = -1;
        updateSearchUi();
        if (state.searchMatches.length > 0) {
          el.searchPrevBtn.classList.remove("hidden");
          el.searchNextBtn.classList.remove("hidden");
        } else {
          el.searchPrevBtn.classList.add("hidden");
          el.searchNextBtn.classList.add("hidden");
        }
      });
      el.searchInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          stepSearch(e.shiftKey ? -1 : 1);
        }
      });
      el.searchPrevBtn.addEventListener("click", () => stepSearch(-1));
      el.searchNextBtn.addEventListener("click", () => stepSearch(1));
      el.searchClearBtn.addEventListener("click", () => {
        state.searchQuery = "";
        el.searchInput.value = "";
        state.searchMatches = [];
        state.searchIndex = -1;
        updateSearchUi();
      });

      // Layout Direction
      el.dirLrBtn.addEventListener("click", () => {
        state.direction = "LR";
        el.dirLrBtn.classList.add("active");
        el.dirTbBtn.classList.remove("active");
        renderGraphOnly();
        fitView();
      });
      el.dirTbBtn.addEventListener("click", () => {
        state.direction = "TB";
        el.dirTbBtn.classList.add("active");
        el.dirLrBtn.classList.remove("active");
        renderGraphOnly();
        fitView();
      });

      // Zoom / Pan
      let panning = false;
      let panStart = { x: 0, y: 0 };
      let didPanDrag = false;
      el.graphViewport.addEventListener("mousedown", (e) => {
        if (e.target.closest(".json-node, .canvas-controls")) return;
        panning = true;
        didPanDrag = false;
        panStart = { x: e.clientX, y: e.clientY };
        el.graphViewport.classList.add("is-panning");
      });
      window.addEventListener("mousemove", (e) => {
        if (!panning) return;
        didPanDrag = true;
        const dx = e.clientX - panStart.x;
        const dy = e.clientY - panStart.y;
        state.transform.x += dx;
        state.transform.y += dy;
        applyTransform();
      });
      window.addEventListener("mouseup", () => {
        if (panning) {
          panning = false;
          el.graphViewport.classList.remove("is-panning");
        }
      });
      el.graphViewport.addEventListener("wheel", (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.1 : 0.91;
        zoomBy(factor, e.clientX, e.clientY);
      }, { passive: false });
      el.graphViewport.addEventListener("dblclick", (e) => {
        if (e.target.closest(".json-node, .canvas-controls")) return;
        fitView();
      });

      el.zoomInBtn.addEventListener("click", () => zoomBy(1.2));
      el.zoomOutBtn.addEventListener("click", () => zoomBy(1 / 1.2));
      el.fitViewBtn.addEventListener("click", fitView);

      // Graph Node Interactions (delegated)
      el.nodesLayer.addEventListener("click", (e) => {
        e.stopPropagation();

        const collapseBtn = e.target.closest("[data-collapse-id]");
        if (collapseBtn) {
          const id = collapseBtn.getAttribute("data-collapse-id");
          if (state.collapsedPaths.has(id)) state.collapsedPaths.delete(id);
          else state.collapsedPaths.add(id);
          renderGraphOnly();
          return;
        }

        const schemaExpandBtn = e.target.closest("[data-schema-expand]");
        if (schemaExpandBtn) {
          const id = schemaExpandBtn.getAttribute("data-schema-expand");
          state.expandedSchemas.add(id);
          renderGraphOnly();
          return;
        }

        const schemaFoldBtn = e.target.closest("[data-schema-fold]");
        if (schemaFoldBtn) {
          const id = schemaFoldBtn.getAttribute("data-schema-fold");
          state.expandedSchemas.delete(id);
          renderGraphOnly();
          return;
        }

        const refBtn = e.target.closest("[data-target-id]");
        if (refBtn) {
          const targetId = refBtn.getAttribute("data-target-id");
          const parentCard = refBtn.closest(".json-node");
          if (parentCard) {
            const parentId = parentCard.dataset.nodeId;
            state.collapsedPaths.delete(parentId);
            if (state.canExpandSchemas.has(parentId)) {
              state.expandedSchemas.add(parentId);
            }
            state.selectedNodeId = targetId;
            renderGraphOnly();
            highlightSourceLineForNode(targetId);
            focusNode(targetId);
            return;
          }
        }

        const card = e.target.closest(".json-node");
        if (card) {
          const id = card.dataset.nodeId;
          state.selectedNodeId = id;
          renderGraphOnly();
          highlightSourceLineForNode(id);
        }
      });

      // Click empty background deselects node
      el.graphViewport.addEventListener("click", (e) => {
        if (didPanDrag) {
          didPanDrag = false;
          return;
        }
        if (e.target.closest(".json-node, .canvas-controls")) return;
        if (state.selectedNodeId !== null) {
          state.selectedNodeId = null;
          renderGraphOnly();
          highlightSourceLineForNode(null, false);
        }
      });

      // Path Bar Breadcrumb Jump
      el.pathBar.addEventListener("click", (e) => {
        const crumb = e.target.closest("[data-jump-id]");
        if (!crumb) return;
        const targetId = crumb.getAttribute("data-jump-id");
        if (state.layout.nodeById.has(targetId)) {
          state.selectedNodeId = targetId;
          renderGraphOnly();
          highlightSourceLineForNode(targetId);
          focusNode(targetId);
        }
      });
    }

    function startAutoRefresh() {
      if (state.refreshTimer) clearInterval(state.refreshTimer);
      state.refreshTimer = setInterval(() => {
        if (state.autoRefresh && state.sourceMode === "redis" && !state.isEditing) {
          fetchRedisMemory({ isManual: false });
        }
      }, 5000);
    }

    // ===== Boot =====
    async function init() {
      wireEvents();
      // Populate config panel with saved values
      if (state.apiUrl) el.configApiUrl.value = state.apiUrl;
      if (state.apiKey && state.apiKey !== "dev-test-key-123") el.configApiKey.value = state.apiKey;
      const ok = await fetchRedisMemory({ isManual: true });
      startAutoRefresh();
    }

    init();
})();