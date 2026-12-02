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

  const SAMPLE_DATA = {
    session: {
      "ses_20261202_demo": {
        sessionId: "ses_20261202_demo",
        agentId: "orchestrator",
        taskSummary: "Pipeline success for: Fix auth rate limiting",
        outcome: "success",
        decisions: [
          { summary: "Critical path identified", rationale: "Auth flow lacked rate limiter" },
          { summary: "Added rate limiter middleware", rationale: "Prevents brute-force attempts" },
          { summary: "Added integration test", rationale: "Verify 429 threshold behavior" },
          { summary: "Approved with minor notes", rationale: "Consistent with team patterns" }
        ],
        errors: [],
        userCorrections: [],
        beliefUpdates: [
          "Auth service needs a circuit breaker",
          "Middleware pattern works cleanly for auth"
        ],
        active: true,
        retries: 0,
        latencyMs: 142.5,
        owner: null
      }
    },
    orch: {
      "ses_20261202_demo": {
        log: [
          { kind: "start", agent: "orchestrator", summary: "Task started: Fix auth rate limiting", outcome: "success" },
          { kind: "delegate", agent: "analyst", summary: "Delegated to analyst", outcome: "success" },
          { kind: "complete", agent: "analyst", summary: "analyst completed analysis", outcome: "success" },
          { kind: "delegate", agent: "developer", summary: "Delegated to developer", outcome: "success" },
          { kind: "complete", agent: "developer", summary: "developer pushed fix", outcome: "success" },
          { kind: "finish", agent: "orchestrator", summary: "Pipeline completed", outcome: "success" }
        ]
      }
    },
    agent: {
      analyst: {
        "ses_20261202_demo": {
          findings: "3 issues found, 1 critical",
          metadata: {}
        }
      }
    }
  };

  const state = {
    apiKey: localStorage.getItem(API_KEY_STORAGE) || "",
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
    canExpandSchemas: new Set(),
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

  // ===== DOM References =====
  const el = {
    connBadge: document.getElementById("connBadge"),
    autoRefreshBtn: document.getElementById("autoRefreshBtn"),
    autoRefreshDot: document.getElementById("autoRefreshDot"),
    autoRefreshLabel: document.getElementById("autoRefreshLabel"),
    apiKeyBtn: document.getElementById("apiKeyBtn"),
    refreshTopBtn: document.getElementById("refreshTopBtn"),
    narrowNotice: document.getElementById("narrowNotice"),
    dismissNoticeBtn: document.getElementById("dismissNoticeBtn"),
    authPanel: document.getElementById("authPanel"),
    authSubtitle: document.getElementById("authSubtitle"),
    authForm: document.getElementById("authForm"),
    apiKeyInput: document.getElementById("apiKeyInput"),
    useSampleInsteadBtn: document.getElementById("useSampleInsteadBtn"),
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
    splitResizer: document.getElementById("splitResizer"),
    loadRedisBtn: document.getElementById("loadRedisBtn"),
    loadSampleBtn: document.getElementById("loadSampleBtn"),
    uploadJsonBtn: document.getElementById("uploadJsonBtn"),
    uploadFileInput: document.getElementById("uploadFileInput"),
    editToggleBtn: document.getElementById("editToggleBtn"),
    clearJsonBtn: document.getElementById("clearJsonBtn"),
    fullViewBtn: document.getElementById("fullViewBtn"),
    jsonViewer: document.getElementById("jsonViewer"),
    jsonEditorWrap: document.getElementById("jsonEditorWrap"),
    jsonEditor: document.getElementById("jsonEditor"),
    jsonEditorError: document.getElementById("jsonEditorError"),
    formatEditorBtn: document.getElementById("formatEditorBtn"),
    applyEditorBtn: document.getElementById("applyEditorBtn"),
    searchInput: document.getElementById("searchInput"),
    searchCount: document.getElementById("searchCount"),
    searchPrevBtn: document.getElementById("searchPrevBtn"),
    searchNextBtn: document.getElementById("searchNextBtn"),
    searchClearBtn: document.getElementById("searchClearBtn"),
    dirLrBtn: document.getElementById("dirLrBtn"),
    dirTbBtn: document.getElementById("dirTbBtn"),
    graphViewport: document.getElementById("graphViewport"),
    graphGrid: document.getElementById("graphGrid"),
    graphTransform: document.getElementById("graphTransform"),
    edgesSvg: document.getElementById("edgesSvg"),
    nodesLayer: document.getElementById("nodesLayer"),
    graphEmptyState: document.getElementById("graphEmptyState"),
    graphEmptyDesc: document.getElementById("graphEmptyDesc"),
    zoomInBtn: document.getElementById("zoomInBtn"),
    zoomOutBtn: document.getElementById("zoomOutBtn"),
    fitViewBtn: document.getElementById("fitViewBtn"),
    pathBar: document.getElementById("pathBar"),
    collapseAllBtn: document.getElementById("collapseAllBtn"),
    exportMenuBtn: document.getElementById("exportMenuBtn"),
    exportMenu: document.getElementById("exportMenu"),
    exportSvgBtn: document.getElementById("exportSvgBtn"),
    exportPngBtn: document.getElementById("exportPngBtn"),
    exportJsonBtn: document.getElementById("exportJsonBtn"),
    helpText: document.getElementById("helpText"),
    redisStatsText: document.getElementById("redisStatsText")
  };

  // ===== Utilities =====
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeXml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function isPlainObject(val) {
    return val !== null && typeof val === "object" && !Array.isArray(val);
  }

  function isContainer(val) {
    return val !== null && typeof val === "object";
  }

  function childPath(parentPath, key, isArrayItem) {
    if (isArrayItem) return `${parentPath}[${key}]`;
    if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) return `${parentPath}.${key}`;
    return `${parentPath}[${JSON.stringify(key)}]`;
  }

  function formatTtl(ttl) {
    if (ttl === null || ttl === undefined) return "—";
    if (ttl === -1) return "persistent";
    if (ttl < 0) return "expired";
    if (ttl < 60) return `${ttl}s`;
    if (ttl < 3600) return `${Math.floor(ttl / 60)}m ${ttl % 60}s`;
    const h = Math.floor(ttl / 3600);
    const m = Math.floor((ttl % 3600) / 60);
    return `${h}h ${m}m`;
  }

  function truncateText(text, maxLen) {
    const s = String(text);
    return s.length > maxLen ? s.slice(0, maxLen - 1) + "…" : s;
  }

  function getValueType(val) {
    if (val === null) return "null";
    if (Array.isArray(val)) return val.length === 0 ? "empty_array" : "array";
    if (isPlainObject(val)) return Object.keys(val).length === 0 ? "empty_object" : "object";
    const t = typeof val;
    if (t === "string") return "string";
    if (t === "number") return "number";
    if (t === "boolean") return "boolean";
    return "string";
  }

  function setStatus(label, cls) {
    el.connBadge.textContent = label;
    el.connBadge.className = `status-pill ${cls}`;
  }

  // ===== Redis Entries -> JSON Tree / Flat =====
  function buildJsonFromRedis(entries, groupMode) {
    const metaMap = new Map();
    if (groupMode === "flat") {
      const root = {};
      for (const entry of entries) {
        root[entry.key] = entry.value;
        metaMap.set(childPath("$", entry.key, false), {
          key: entry.key,
          type: entry.type,
          ttl: entry.ttl
        });
      }
      return { root, metaMap };
    }

    // Grouped Tree by ':'
    const root = {};
    for (const entry of entries) {
      const parts = String(entry.key).split(":");
      let curr = root;
      let currPath = "$";

      for (let i = 0; i < parts.length; i++) {
        const seg = parts[i] || "(empty)";
        const isLast = i === parts.length - 1;
        const nextPath = childPath(currPath, seg, false);

        if (isLast) {
          if (isPlainObject(curr[seg]) && !isPlainObject(entry.value)) {
            curr[seg]._value = entry.value;
          } else if (isPlainObject(curr[seg]) && isPlainObject(entry.value)) {
            curr[seg] = { ...curr[seg], ...entry.value };
          } else {
            curr[seg] = entry.value;
          }
          metaMap.set(nextPath, {
            key: entry.key,
            type: entry.type,
            ttl: entry.ttl
          });
        } else {
          if (!(seg in curr)) {
            curr[seg] = {};
          } else if (!isPlainObject(curr[seg])) {
            curr[seg] = { _value: curr[seg] };
          }
          curr = curr[seg];
          currPath = nextPath;
        }
      }
    }
    return { root, metaMap };
  }

  // ===== Custom Pretty Printer with Exact Line Map =====
  function stringifyWithLineMap(rootValue) {
    const lines = [];
    const lineMap = new Map();

    function pushLine(text, html, path) {
      lines.push({ text, html, path });
      return lines.length; // 1-indexed
    }

    function formatPrimitiveHtml(val) {
      if (val === null) return `<span class="tok-null">null</span>`;
      if (typeof val === "string") return `<span class="tok-str">${escapeHtml(JSON.stringify(val))}</span>`;
      if (typeof val === "number") return `<span class="tok-num">${escapeHtml(String(val))}</span>`;
      if (typeof val === "boolean") return `<span class="tok-bool">${val ? "true" : "false"}</span>`;
      return `<span class="tok-str">${escapeHtml(JSON.stringify(String(val)))}</span>`;
    }

    function walk(val, path, indentLevel, prefixText, prefixHtml, suffixText, suffixHtml) {
      const indent = "  ".repeat(indentLevel);

      if (Array.isArray(val)) {
        if (val.length === 0) {
          const ln = pushLine(
            `${indent}${prefixText}[]${suffixText}`,
            `${indent}${prefixHtml}<span class="tok-punct">[]</span>${suffixHtml}`,
            path
          );
          lineMap.set(path, { startLine: ln, endLine: ln });
          return;
        }
        const startLine = pushLine(
          `${indent}${prefixText}[`,
          `${indent}${prefixHtml}<span class="tok-punct">[</span>`,
          path
        );
        val.forEach((item, idx) => {
          const comma = idx < val.length - 1 ? "," : "";
          const commaHtml = comma ? `<span class="tok-punct">,</span>` : "";
          const itemPath = childPath(path, idx, true);
          walk(item, itemPath, indentLevel + 1, "", "", comma, commaHtml);
        });
        const endLine = pushLine(
          `${indent}]${suffixText}`,
          `${indent}<span class="tok-punct">]</span>${suffixHtml}`,
          path
        );
        lineMap.set(path, { startLine, endLine });
        return;
      }

      if (isPlainObject(val)) {
        const keys = Object.keys(val);
        if (keys.length === 0) {
          const ln = pushLine(
            `${indent}${prefixText}{}${suffixText}`,
            `${indent}${prefixHtml}<span class="tok-punct">{}</span>${suffixHtml}`,
            path
          );
          lineMap.set(path, { startLine: ln, endLine: ln });
          return;
        }
        const startLine = pushLine(
          `${indent}${prefixText}{`,
          `${indent}${prefixHtml}<span class="tok-punct">{</span>`,
          path
        );
        keys.forEach((k, idx) => {
          const comma = idx < keys.length - 1 ? "," : "";
          const commaHtml = comma ? `<span class="tok-punct">,</span>` : "";
          const kJson = JSON.stringify(k);
          const keyText = `${kJson}: `;
          const keyHtml = `<span class="tok-key">${escapeHtml(kJson)}</span><span class="tok-punct">: </span>`;
          const childP = childPath(path, k, false);
          walk(val[k], childP, indentLevel + 1, keyText, keyHtml, comma, commaHtml);
        });
        const endLine = pushLine(
          `${indent}}${suffixText}`,
          `${indent}<span class="tok-punct">}</span>${suffixHtml}`,
          path
        );
        lineMap.set(path, { startLine, endLine });
        return;
      }

      const primText = JSON.stringify(val);
      const ln = pushLine(
        `${indent}${prefixText}${primText}${suffixText}`,
        `${indent}${prefixHtml}${formatPrimitiveHtml(val)}${suffixHtml}`,
        path
      );
      lineMap.set(path, { startLine: ln, endLine: ln });
    }

    walk(rootValue, "$", 0, "", "", "", "");
    return { lines, lineMap };
  }

  // ===== Schema Detection & Graph Model Builder =====
  function detectHomogeneousSchema(arr) {
    if (!Array.isArray(arr) || arr.length < SCHEMA_THRESHOLD) return null;
    const objItems = arr.filter(isPlainObject);
    if (objItems.length / arr.length < 0.8 || objItems.length === 0) return null;

    const fieldStats = new Map();
    for (const item of objItems) {
      for (const [k, v] of Object.entries(item)) {
        if (!fieldStats.has(k)) {
          fieldStats.set(k, { count: 0, types: new Map() });
        }
        const stat = fieldStats.get(k);
        stat.count += 1;
        const vt = Array.isArray(v) ? "array" : isPlainObject(v) ? "object" : v === null ? "null" : typeof v;
        stat.types.set(vt, (stat.types.get(vt) || 0) + 1);
      }
    }

    if (fieldStats.size === 0 || fieldStats.size > 24) return null;

    const fields = [];
    for (const [k, stat] of fieldStats.entries()) {
      let dominantType = "string";
      let maxTypeCount = -1;
      for (const [t, c] of stat.types.entries()) {
        if (c > maxTypeCount) {
          maxTypeCount = c;
          dominantType = t;
        }
      }
      const pct = Math.round((stat.count / arr.length) * 100);
      fields.push({
        key: k,
        dominantType: stat.types.size > 1 && maxTypeCount / stat.count < 0.7 ? "mixed" : dominantType,
        coverage: `${pct}%`
      });
    }
    return fields;
  }

  function countDescendants(val) {
    if (!isContainer(val)) return 0;
    const schema = Array.isArray(val) ? detectHomogeneousSchema(val) : null;
    if (schema) return 0; // schema folds records internally
    let total = 0;
    const items = Array.isArray(val) ? val : Object.values(val);
    for (const item of items) {
      if (isContainer(item)) {
        const isEmpty = Array.isArray(item) ? item.length === 0 : Object.keys(item).length === 0;
        if (!isEmpty || isContainer(item)) {
          total += 1 + countDescendants(item);
        }
      }
    }
    return total;
  }

  function buildGraphModel(rootVal) {
    const nodes = [];
    const edges = [];
    const nodeById = new Map();
    const canExpandSchemas = new Set();
    let maxDepth = 0;

    function addContainerNode(val, id, title, pathSegments, depth, parentId, edgeLabel, isArrayEdge) {
      maxDepth = Math.max(maxDepth, depth);
      const isArr = Array.isArray(val);
      const schemaFields = isArr ? detectHomogeneousSchema(val) : null;
      if (schemaFields) canExpandSchemas.add(id);

      const useSchemaCard = Boolean(schemaFields && !state.expandedSchemas.has(id));
      const isCollapsed = state.collapsedPaths.has(id);

      let kind = "object";
      if (id === "$") kind = "root";
      else if (useSchemaCard) kind = "schema";
      else if (isArr) kind = "array";

      const keysOrItems = isArr ? val : Object.entries(val);
      const memberCount = isArr ? val.length : keysOrItems.length;
      const countBadge = isArr ? `[${memberCount}]` : `{${memberCount}}`;
      const rows = [];
      let hasChildContainers = false;
      const hiddenDescendants = isCollapsed ? countDescendants(val) : 0;

      const node = {
        id,
        title,
        kind,
        isArray: isArr,
        isSchema: useSchemaCard,
        wasExpandedFromSchema: Boolean(schemaFields && state.expandedSchemas.has(id)),
        countBadge,
        recordCount: isArr ? val.length : 0,
        rows,
        pathSegments,
        depth,
        canCollapse: false,
        isCollapsed,
        hiddenDescendants,
        height: HEADER_H + ROW_H + 4,
        width: CARD_WIDTH,
        children: [],
        redisMeta: state.redisMetaByPath.get(id) || null,
        x: 0,
        y: 0
      };

      nodes.push(node);
      nodeById.set(id, node);

      if (parentId) {
        const parentNode = nodeById.get(parentId);
        if (parentNode) parentNode.children.push(node);
        edges.push({
          id: `${parentId}->${id}`,
          source: parentId,
          target: id,
          label: edgeLabel,
          isArrayEdge
        });
      }

      if (useSchemaCard) {
        for (const f of schemaFields) {
          rows.push({
            kind: "schema_field",
            key: f.key,
            keyDisplay: `${JSON.stringify(f.key)}:`,
            schemaType: f.dominantType,
            coverage: f.coverage
          });
        }
      } else if (memberCount === 0) {
        rows.push({
          kind: "empty",
          displayValue: isArr ? "[]" : "{}"
        });
      } else if (isArr) {
        val.forEach((item, idx) => {
          const itemPath = childPath(id, idx, true);
          const vType = getValueType(item);
          const childIsContainer = isContainer(item);
          if (childIsContainer) hasChildContainers = true;

          rows.push({
            kind: "entry",
            key: String(idx),
            keyDisplay: String(idx),
            isIndexKey: true,
            value: item,
            valueType: vType,
            childId: childIsContainer ? itemPath : null,
            childCountBadge: Array.isArray(item)
              ? `[${item.length}] ›`
              : isPlainObject(item)
                ? `{${Object.keys(item).length}} ›`
                : null
          });

          if (childIsContainer && !isCollapsed) {
            addContainerNode(
              item,
              itemPath,
              `[${idx}]`,
              [...pathSegments, `[${idx}]`],
              depth + 1,
              id,
              `[${idx}]`,
              true
            );
          }
        });
      } else {
        for (const [k, v] of keysOrItems) {
          const propPath = childPath(id, k, false);
          const vType = getValueType(v);
          const childIsContainer = isContainer(v);
          if (childIsContainer) hasChildContainers = true;

          rows.push({
            kind: "entry",
            key: k,
            keyDisplay: `${JSON.stringify(k)}:`,
            isIndexKey: false,
            value: v,
            valueType: vType,
            childId: childIsContainer ? propPath : null,
            childCountBadge: Array.isArray(v)
              ? `[${v.length}] ›`
              : isPlainObject(v)
                ? `{${Object.keys(v).length}} ›`
                : null
          });

          if (childIsContainer && !isCollapsed) {
            addContainerNode(
              v,
              propPath,
              JSON.stringify(k),
              [...pathSegments, k],
              depth + 1,
              id,
              k,
              Array.isArray(v)
            );
          }
        }
      }

      node.canCollapse = hasChildContainers && !useSchemaCard;
      const bodyHeight = Math.max(1, rows.length) * ROW_H;
      const extraFooter = useSchemaCard ? FOOTER_H : isCollapsed && hiddenDescendants > 0 ? COLLAPSED_FOOTER_H : 0;
      node.height = HEADER_H + bodyHeight + extraFooter + 4;
    }

    if (isContainer(rootVal)) {
      addContainerNode(rootVal, "$", "$", ["$"], 0, null, "", false);
    }

    state.canExpandSchemas = canExpandSchemas;
    return { nodes, edges, nodeById, maxDepth };
  }

  // ===== Tidy Layered Tree Layout (LR & TB) =====
  function layoutGraph(model, direction) {
    const { nodes, edges, nodeById } = model;
    if (nodes.length === 0) {
      return { nodes, edges, nodeById, width: 0, height: 0 };
    }

    const root = nodeById.get("$");
    if (!root) return { nodes, edges, nodeById, width: 0, height: 0 };

    if (direction === "LR") {
      function computeSubtreeH(node) {
        if (node.children.length === 0) {
          node._sub = node.height;
          return node._sub;
        }
        let sum = 0;
        for (const ch of node.children) {
          sum += computeSubtreeH(ch);
        }
        sum += LR_Y_GAP * (node.children.length - 1);
        node._sub = Math.max(node.height, sum);
        return node._sub;
      }

      function placeLR(node, depth, topY) {
        node.x = depth * (CARD_WIDTH + LR_X_GAP);
        if (node.children.length === 0) {
          node.y = topY + (node._sub - node.height) / 2;
          return;
        }
        let childrenTotal = 0;
        for (const ch of node.children) childrenTotal += ch._sub;
        childrenTotal += LR_Y_GAP * (node.children.length - 1);

        let cursorY = topY + (node._sub - childrenTotal) / 2;
        for (const ch of node.children) {
          placeLR(ch, depth + 1, cursorY);
          cursorY += ch._sub + LR_Y_GAP;
        }
        const first = node.children[0];
        const last = node.children[node.children.length - 1];
        const spanCenter = (first.y + first.height / 2 + (last.y + last.height / 2)) / 2;
        node.y = spanCenter - node.height / 2;
      }

      computeSubtreeH(root);
      placeLR(root, 0, 0);
    } else {
      // TB Top-to-Bottom
      const maxHeightByDepth = new Map();
      for (const n of nodes) {
        maxHeightByDepth.set(n.depth, Math.max(maxHeightByDepth.get(n.depth) || 0, n.height));
      }
      const depthTopY = new Map();
      let accY = 0;
      const maxD = Math.max(...maxHeightByDepth.keys());
      for (let d = 0; d <= maxD; d++) {
        depthTopY.set(d, accY);
        accY += (maxHeightByDepth.get(d) || 80) + TB_Y_GAP;
      }

      function computeSubtreeW(node) {
        if (node.children.length === 0) {
          node._sub = CARD_WIDTH;
          return node._sub;
        }
        let sum = 0;
        for (const ch of node.children) sum += computeSubtreeW(ch);
        sum += TB_X_GAP * (node.children.length - 1);
        node._sub = Math.max(CARD_WIDTH, sum);
        return node._sub;
      }

      function placeTB(node, leftX) {
        node.y = depthTopY.get(node.depth) || 0;
        if (node.children.length === 0) {
          node.x = leftX + (node._sub - CARD_WIDTH) / 2;
          return;
        }
        let childrenTotal = 0;
        for (const ch of node.children) childrenTotal += ch._sub;
        childrenTotal += TB_X_GAP * (node.children.length - 1);

        let cursorX = leftX + (node._sub - childrenTotal) / 2;
        for (const ch of node.children) {
          placeTB(ch, cursorX);
          cursorX += ch._sub + TB_X_GAP;
        }
        const first = node.children[0];
        const last = node.children[node.children.length - 1];
        const spanCenter = (first.x + CARD_WIDTH / 2 + (last.x + CARD_WIDTH / 2)) / 2;
        node.x = spanCenter - CARD_WIDTH / 2;
      }

      computeSubtreeW(root);
      placeTB(root, 0);
    }

    let maxX = 0;
    let maxY = 0;
    for (const n of nodes) {
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }
    return { nodes, edges, nodeById, width: maxX, height: maxY };
  }

  // ===== Smoothstep Orthogonal Edge Geometry =====
  function computeEdgeGeometry(edge, nodeById, direction) {
    const src = nodeById.get(edge.source);
    const tgt = nodeById.get(edge.target);
    if (!src || !tgt) return null;

    if (direction === "LR") {
      const sx = src.x + src.width;
      const sy = src.y + src.height / 2;
      const tx = tgt.x;
      const ty = tgt.y + tgt.height / 2;
      const midX = sx + (tx - sx) * 0.42;
      const labelX = midX + (tx - midX) * 0.48;
      const labelY = ty;

      if (Math.abs(sy - ty) < 1.5) {
        return { d: `M ${sx} ${sy} L ${tx} ${ty}`, labelX: (sx + tx) / 2, labelY: sy };
      }
      const r = Math.min(7, Math.abs(tx - sx) * 0.25, Math.abs(ty - sy) / 2);
      const dirY = ty > sy ? 1 : -1;
      const d = [
        `M ${sx} ${sy}`,
        `L ${midX - r} ${sy}`,
        `Q ${midX} ${sy} ${midX} ${sy + dirY * r}`,
        `L ${midX} ${ty - dirY * r}`,
        `Q ${midX} ${ty} ${midX + r} ${ty}`,
        `L ${tx} ${ty}`
      ].join(" ");
      return { d, labelX, labelY };
    }

    // TB
    const sx = src.x + src.width / 2;
    const sy = src.y + src.height;
    const tx = tgt.x + tgt.width / 2;
    const ty = tgt.y;
    const midY = sy + (ty - sy) * 0.42;
    const labelX = tx;
    const labelY = midY + (ty - midY) * 0.48;

    if (Math.abs(sx - tx) < 1.5) {
      return { d: `M ${sx} ${sy} L ${tx} ${ty}`, labelX: sx, labelY: (sy + ty) / 2 };
    }
    const r = Math.min(7, Math.abs(ty - sy) * 0.25, Math.abs(tx - sx) / 2);
    const dirX = tx > sx ? 1 : -1;
    const d = [
      `M ${sx} ${sy}`,
      `L ${sx} ${midY - r}`,
      `Q ${sx} ${midY} ${sx + dirX * r} ${midY}`,
      `L ${tx - dirX * r} ${midY}`,
      `Q ${tx} ${midY} ${tx} ${midY + r}`,
      `L ${tx} ${ty}`
    ].join(" ");
    return { d, labelX, labelY };
  }

  // ===== Search Across Full JSON Model =====
  function computeSearchMatches(query) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const matches = [];

    function walk(val, path, ancestorPaths) {
      if (Array.isArray(val)) {
        val.forEach((item, idx) => {
          const itemPath = childPath(path, idx, true);
          if (isContainer(item)) {
            if (String(idx).includes(q)) {
              matches.push({ nodeId: path, rowKey: String(idx), ancestorPaths });
            }
            walk(item, itemPath, [...ancestorPaths, path]);
          } else {
            const primStr = item === null ? "null" : String(item).toLowerCase();
            if (String(idx).includes(q) || primStr.includes(q)) {
              matches.push({ nodeId: path, rowKey: String(idx), ancestorPaths });
            }
          }
        });
      } else if (isPlainObject(val)) {
        for (const [k, v] of Object.entries(val)) {
          const kLower = k.toLowerCase();
          const propPath = childPath(path, k, false);
          if (isContainer(v)) {
            if (kLower.includes(q)) {
              matches.push({ nodeId: path, rowKey: k, ancestorPaths });
            }
            walk(v, propPath, [...ancestorPaths, path]);
          } else {
            const primStr = v === null ? "null" : String(v).toLowerCase();
            if (kLower.includes(q) || primStr.includes(q)) {
              matches.push({ nodeId: path, rowKey: k, ancestorPaths });
            }
          }
        }
      }
    }

    if (isContainer(state.json)) {
      walk(state.json, "$", []);
    }
    return matches;
  }

  function revealAndFocusMatch(match) {
    if (!match) return;
    for (const anc of match.ancestorPaths) {
      state.collapsedPaths.delete(anc);
      state.expandedSchemas.add(anc);
    }
    state.collapsedPaths.delete(match.nodeId);
    const parentArrayMatch = match.nodeId.match(/^(.*)\[\d+\]$/);
    if (parentArrayMatch) {
      state.expandedSchemas.add(parentArrayMatch[1]);
    }
    state.selectedNodeId = match.nodeId;
    renderGraphOnly();
    highlightSourceLineForNode(match.nodeId);
    focusNode(match.nodeId);
  }

  // ===== Rendering: Source JSON =====
  function renderSourceViewer() {
    const { lines, lineMap } = stringifyWithLineMap(state.json);
    state.lineMap = lineMap;
    state.lineObjects = lines;

    const htmlParts = new Array(lines.length);
    for (let i = 0; i < lines.length; i++) {
      const ln = i + 1;
      const item = lines[i];
      htmlParts[i] =
        `<div class="json-line" data-line="${ln}" data-path="${escapeHtml(item.path)}">` +
        `<span class="json-gutter">${ln}</span>` +
        `<span class="json-code">${item.html}</span>` +
        `</div>`;
    }
    el.jsonViewer.innerHTML = htmlParts.join("");
    highlightSourceLineForNode(state.selectedNodeId, false);
  }

  function highlightSourceLineForNode(nodeId, scrollIntoView = true) {
    const prevActive = el.jsonViewer.querySelectorAll(".is-active, .is-in-block");
    prevActive.forEach((node) => node.classList.remove("is-active", "is-in-block"));

    if (!nodeId) return;
    const span = state.lineMap.get(nodeId);
    if (!span) return;

    const startEl = el.jsonViewer.querySelector(`.json-line[data-line="${span.startLine}"]`);
    if (startEl) startEl.classList.add("is-active");

    for (let l = span.startLine + 1; l <= span.endLine; l++) {
      const row = el.jsonViewer.querySelector(`.json-line[data-line="${l}"]`);
      if (row) row.classList.add("is-in-block");
    }

    if (scrollIntoView && startEl) {
      startEl.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }

  // ===== Rendering: Graph Canvas =====
  function renderEdgesSvg(layout) {
    const svg = el.edgesSvg;
    const { edges, nodeById } = layout;
    if (edges.length === 0) {
      svg.innerHTML = "";
      return;
    }

    svg.setAttribute("width", String(Math.max(1, layout.width + 80)));
    svg.setAttribute("height", String(Math.max(1, layout.height + 80)));

    const parts = [];
    for (const edge of edges) {
      const geom = computeEdgeGeometry(edge, nodeById, state.direction);
      if (!geom) continue;
      const isSelectedTarget = state.selectedNodeId === edge.target;
      const dash = isSelectedTarget ? ` stroke-dasharray="6 4"` : "";
      const pillFill = isSelectedTarget
        ? "#FEF08A"
        : edge.isArrayEdge
          ? "#E9D5FF"
          : "#FFFFFF";
      const labelStr = truncateText(edge.label, 18);
      const pillW = Math.max(24, labelStr.length * 7.2 + 14);
      const pillH = 20;

      parts.push(
        `<path d="${geom.d}" fill="none" stroke="#1E1B2E" stroke-width="2.5" stroke-linecap="round"${dash}/>` +
        `<g transform="translate(${geom.labelX}, ${geom.labelY})">` +
        `<rect x="${-pillW / 2}" y="${-pillH / 2}" width="${pillW}" height="${pillH}" rx="4" ry="4" fill="${pillFill}" stroke="#1E1B2E" stroke-width="1.4"/>` +
        `<text x="0" y="3.5" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="11" font-weight="800" fill="#111827">${escapeXml(labelStr)}</text>` +
        `</g>`
      );
    }
    svg.innerHTML = parts.join("");
  }

  function formatRowValueHtml(row) {
    if (row.kind === "empty") {
      return `<span class="row-empty">${escapeHtml(row.displayValue)}</span>`;
    }
    if (row.kind === "schema_field") {
      const typeCls =
        row.schemaType === "number" ? "val-number"
          : row.schemaType === "boolean" ? "val-boolean"
            : row.schemaType === "null" ? "val-null"
              : row.schemaType === "array" ? "val-boolean"
                : "val-string";
      return `<span class="val-pill ${typeCls}">${escapeHtml(row.schemaType)} ${escapeHtml(row.coverage)}</span>`;
    }

    const vt = row.valueType;
    if (vt === "object" || vt === "empty_object") {
      return `<button type="button" class="val-ref-btn val-ref-obj" data-target-id="${escapeHtml(row.childId)}">${escapeHtml(row.childCountBadge)}</button>`;
    }
    if (vt === "array" || vt === "empty_array") {
      return `<button type="button" class="val-ref-btn val-ref-arr" data-target-id="${escapeHtml(row.childId)}">${escapeHtml(row.childCountBadge)}</button>`;
    }
    if (vt === "string") {
      const display = truncateText(JSON.stringify(row.value), 22);
      return `<span class="val-pill val-string" title="${escapeHtml(row.value)}">${escapeHtml(display)}</span>`;
    }
    if (vt === "number") {
      return `<span class="val-pill val-number">${escapeHtml(String(row.value))}</span>`;
    }
    if (vt === "boolean") {
      return `<span class="val-pill val-boolean">${row.value ? "true" : "false"}</span>`;
    }
    return `<span class="val-pill val-null">null</span>`;
  }

  function renderNodesLayer(layout) {
    const matchNodeIds = new Set(state.searchMatches.map((m) => m.nodeId));
    const currentMatch = state.searchIndex >= 0 ? state.searchMatches[state.searchIndex] : null;
    const isLR = state.direction === "LR";

    const parts = layout.nodes.map((node) => {
      const isSelected = state.selectedNodeId === node.id;
      const isMatch = matchNodeIds.has(node.id);
      const classes = [
        "json-node",
        `kind-${node.kind}`,
        isSelected ? "is-selected" : "",
        isMatch ? "is-search-match" : ""
      ].filter(Boolean).join(" ");

      const targetHandle = node.id !== "$"
        ? `<span class="node-handle ${isLR ? "node-handle-left" : "node-handle-top"}"></span>`
        : "";
      const sourceHandle = node.children.length > 0
        ? `<span class="node-handle ${isLR ? "node-handle-right" : "node-handle-bottom"}"></span>`
        : "";

      const shapePill = node.isSchema ? `<span class="node-shape-pill">SHAPE</span>` : "";
      const schemaReturnBtn = node.wasExpandedFromSchema
        ? `<button type="button" class="node-collapse-btn" data-schema-fold="${escapeHtml(node.id)}" title="Fold back into SHAPE schema card">⊟</button>`
        : "";
      const collapseBtn = node.canCollapse
        ? `<button type="button" class="node-collapse-btn" data-collapse-id="${escapeHtml(node.id)}" title="${node.isCollapsed ? "Expand branch" : "Collapse branch"}">${node.isCollapsed ? "+" : "−"}</button>`
        : "";

      const rowsHtml = node.rows.map((row) => {
        if (row.kind === "empty") {
          return `<li class="node-row"><span class="row-empty">${escapeHtml(row.displayValue)}</span></li>`;
        }
        const rowMatched = currentMatch && currentMatch.nodeId === node.id && currentMatch.rowKey === row.key;
        const keyClass = row.isIndexKey ? "row-key row-key-index" : "row-key";
        return (
          `<li class="node-row${rowMatched ? " is-row-match" : ""}">` +
          `<span class="${keyClass}" title="${escapeHtml(row.key)}">${escapeHtml(row.keyDisplay)}</span>` +
          formatRowValueHtml(row) +
          `</li>`
        );
      }).join("");

      const collapsedFooter = node.isCollapsed && node.hiddenDescendants > 0
        ? `<div class="node-collapsed-footer"><span>{ … }</span><span>+${node.hiddenDescendants}</span></div>`
        : "";

      const schemaFooter = node.isSchema
        ? `<div class="schema-footer"><span>${node.recordCount} records</span><button type="button" class="schema-toggle-btn" data-schema-expand="${escapeHtml(node.id)}">Show records</button></div>`
        : "";

      return (
        `<div class="${classes}" data-node-id="${escapeHtml(node.id)}" style="left:${node.x}px;top:${node.y}px;">` +
        targetHandle +
        `<div class="node-header">` +
        `<span class="node-title" title="${escapeHtml(node.title)}">${escapeHtml(node.title)}</span>` +
        `<span class="node-header-right">` +
        `<span class="node-count-pill">${escapeHtml(node.countBadge)}</span>` +
        shapePill +
        schemaReturnBtn +
        collapseBtn +
        `</span>` +
        `</div>` +
        `<ul class="node-rows">${rowsHtml}</ul>` +
        collapsedFooter +
        schemaFooter +
        sourceHandle +
        `</div>`
      );
    });

    el.nodesLayer.innerHTML = parts.join("");
  }

  function renderPathFooter(layout) {
    const selected = state.selectedNodeId ? layout.nodeById.get(state.selectedNodeId) : null;
    if (!selected) {
      el.pathBar.innerHTML =
        `<span class="path-summary tabular-nums">${layout.nodes.length} nodes &middot; ${layout.edges.length} links &middot; select a node for its path</span>`;
      return;
    }

    const segs = selected.pathSegments;
    const parts = [];
    let runningPath = "$";
    segs.forEach((seg, idx) => {
      if (idx === 0) {
        runningPath = "$";
      } else if (seg.startsWith("[") && seg.endsWith("]")) {
        runningPath = `${runningPath}${seg}`;
      } else {
        runningPath = childPath(runningPath, seg, false);
      }
      if (idx > 0) parts.push(`<span class="path-sep">&rsaquo;</span>`);
      parts.push(`<button type="button" class="path-crumb" data-jump-id="${escapeHtml(runningPath)}">${escapeHtml(seg)}</button>`);
    });

    parts.push(`<button type="button" id="copyPathBtn" class="brutal-btn brutal-btn-xs">Copy</button>`);

    if (selected.redisMeta) {
      const m = selected.redisMeta;
      parts.push(`<span class="path-meta" title="Redis Key Metadata">${escapeHtml(m.type)} &middot; TTL ${escapeHtml(formatTtl(m.ttl))}</span>`);
    }

    el.pathBar.innerHTML = parts.join("");
    const copyBtn = document.getElementById("copyPathBtn");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        navigator.clipboard?.writeText(selected.id);
        copyBtn.textContent = "Copied!";
        setTimeout(() => { copyBtn.textContent = "Copy"; }, 1200);
      });
    }
  }

  function renderHeaderMeta(model, layout) {
    el.graphStatsBadge.textContent = `${layout.nodes.length} nodes · depth ${model.maxDepth}`;
    const foldedCount = state.collapsedPaths.size;
    if (foldedCount > 0) {
      el.foldedBadge.textContent = `${foldedCount} FOLDED`;
      el.foldedBadge.classList.remove("hidden");
    } else {
      el.foldedBadge.classList.add("hidden");
    }

    el.collapseAllBtn.textContent = foldedCount > 0 ? "Expand all" : "Collapse all";
  }

  function renderGraphOnly() {
    const model = buildGraphModel(state.json);
    const layout = layoutGraph(model, state.direction);
    state.layout = layout;

    if (layout.nodes.length === 0) {
      el.graphEmptyState.classList.remove("hidden");
      el.edgesSvg.innerHTML = "";
      el.nodesLayer.innerHTML = "";
    } else {
      el.graphEmptyState.classList.add("hidden");
      renderEdgesSvg(layout);
      renderNodesLayer(layout);
    }

    renderPathFooter(layout);
    renderHeaderMeta(model, layout);
    applyTransform();
  }

  function renderAll({ fit = false } = {}) {
    renderSourceViewer();
    state.searchMatches = computeSearchMatches(state.searchQuery);
    updateSearchUi();
    renderGraphOnly();
    if (fit) fitView();
  }

  // ===== Viewport Transform, Pan, Zoom, Fit =====
  function applyTransform() {
    const { x, y, scale } = state.transform;
    el.graphTransform.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    const gridSize = 18 * scale;
    el.graphGrid.style.backgroundSize = `${gridSize}px ${gridSize}px`;
    el.graphGrid.style.backgroundPosition = `${x}px ${y}px`;
  }

  function fitView() {
    const { nodes } = state.layout;
    if (!nodes || nodes.length === 0) return;

    const vw = el.graphViewport.clientWidth || 640;
    const vh = el.graphViewport.clientHeight || 440;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }

    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);
    const pad = 42;
    const scale = Math.min(1.08, Math.max(0.18, Math.min((vw - pad * 2) / contentW, (vh - pad * 2) / contentH)));
    const x = (vw - contentW * scale) / 2 - minX * scale;
    const y = (vh - contentH * scale) / 2 - minY * scale;

    state.transform = { x, y, scale };
    applyTransform();
  }

  function zoomBy(factor, clientX, clientY) {
    const rect = el.graphViewport.getBoundingClientRect();
    const px = clientX !== undefined ? clientX - rect.left : rect.width / 2;
    const py = clientY !== undefined ? clientY - rect.top : rect.height / 2;

    const oldScale = state.transform.scale;
    const newScale = Math.min(2.4, Math.max(0.15, oldScale * factor));
    const ratio = newScale / oldScale;

    state.transform = {
      x: px - (px - state.transform.x) * ratio,
      y: py - (py - state.transform.y) * ratio,
      scale: newScale
    };
    applyTransform();
  }

  function focusNode(nodeId) {
    const node = state.layout.nodeById.get(nodeId);
    if (!node) return;
    const vw = el.graphViewport.clientWidth || 640;
    const vh = el.graphViewport.clientHeight || 440;
    const scale = Math.max(state.transform.scale, 0.8);
    const cx = node.x + node.width / 2;
    const cy = node.y + node.height / 2;
    state.transform = {
      x: vw / 2 - cx * scale,
      y: vh / 2 - cy * scale,
      scale
    };
    applyTransform();
  }

  // ===== Search UI Sync =====
  function updateSearchUi() {
    const hasQuery = state.searchQuery.trim().length > 0;
    el.searchClearBtn.classList.toggle("hidden", !hasQuery);
    el.searchCount.classList.toggle("hidden", !hasQuery);
    if (hasQuery) {
      const total = state.searchMatches.length;
      const cur = total > 0 && state.searchIndex >= 0 ? state.searchIndex + 1 : 0;
      el.searchCount.textContent = `${cur}/${total}`;
    }
  }

  function stepSearch(delta) {
    if (state.searchMatches.length === 0) return;
    const total = state.searchMatches.length;
    if (state.searchIndex < 0) {
      state.searchIndex = delta >= 0 ? 0 : total - 1;
    } else {
      state.searchIndex = (state.searchIndex + delta + total) % total;
    }
    updateSearchUi();
    revealAndFocusMatch(state.searchMatches[state.searchIndex]);
  }

  // ===== Redis API Fetching =====
  function setJsonDocument(newJson, mode, metaMap = new Map(), { fit = false } = {}) {
    state.json = isContainer(newJson) ? newJson : { value: newJson };
    state.sourceMode = mode;
    state.redisMetaByPath = metaMap;
    if (mode === "redis") {
      el.sourceModeBadge.textContent = "REDIS JSON";
      el.sourceModeBadge.className = "badge badge-yellow";
    } else if (mode === "sample") {
      el.sourceModeBadge.textContent = "SAMPLE DATA";
      el.sourceModeBadge.className = "badge badge-purple";
    } else {
      el.sourceModeBadge.textContent = "CUSTOM JSON";
      el.sourceModeBadge.className = "badge badge-green";
    }
    renderAll({ fit });
  }

  async function fetchRedisMemory({ isManual = false } = {}) {
    const pattern = (el.patternInput.value || "*").trim() || "*";
    state.pattern = pattern;
    const headers = {};
    if (state.apiKey) {
      headers["x-api-key"] = state.apiKey;
    }

    try {
      const resp = await fetch(`/api/memory?pattern=${encodeURIComponent(pattern)}&limit=500`, { headers });
      if (resp.status === 401) {
        setStatus("AUTH REQUIRED", "status-warn");
        el.authPanel.classList.remove("hidden");
        el.redisStatsText.textContent = "Authentication required (x-api-key)";
        if (isManual || Object.keys(state.json).length === 0) {
          el.authSubtitle.innerHTML = "Enter your <code>MCP_API_KEY</code> to read live JSON keys from Redis, or click <strong>Preview Sample</strong>.";
        }
        return false;
      }
      if (!resp.ok) {
        const text = await resp.text();
        throw new Error(`HTTP ${resp.status}: ${text}`);
      }

      const data = await resp.json();
      if (!data.ok) throw new Error(data.error || "Unknown API error");

      el.authPanel.classList.add("hidden");
      setStatus("LIVE REDIS", "status-ok");
      state.lastEntries = data.entries || [];
      state.redisStats = data;

      const syncTime = new Date(data.fetchedAt || Date.now()).toLocaleTimeString();
      const memStr = data.usedMemoryHuman ? ` · ${data.usedMemoryHuman}` : "";
      const truncStr = data.truncated ? ` (showing ${data.returnedKeys}/${data.matchedKeys})` : "";
      el.redisStatsText.textContent = `${data.returnedKeys} keys${truncStr}${memStr} · Synced ${syncTime}`;

      const { root, metaMap } = buildJsonFromRedis(state.lastEntries, state.groupMode);
      if (state.lastEntries.length === 0) {
        el.graphEmptyDesc.textContent = `Redis returned 0 keys matching "${pattern}". Run an agent/session or try pattern "*".`;
      }

      const shouldFit = !state.hasAutoFittedInitial || isManual;
      state.hasAutoFittedInitial = true;
      setJsonDocument(root, "redis", metaMap, { fit: shouldFit });
      return true;
    } catch (err) {
      setStatus("OFFLINE / ERR", "status-err");
      el.redisStatsText.textContent = `API error: ${err.message}`;
      return false;
    }
  }

  function rebuildFromCachedRedis({ fit = false } = {}) {
    if (state.sourceMode !== "redis") return;
    const { root, metaMap } = buildJsonFromRedis(state.lastEntries, state.groupMode);
    setJsonDocument(root, "redis", metaMap, { fit });
  }

  function startAutoRefresh() {
    if (state.refreshTimer) clearInterval(state.refreshTimer);
    state.refreshTimer = setInterval(() => {
      if (state.autoRefresh && state.sourceMode === "redis" && !state.isEditing) {
        fetchRedisMemory({ isManual: false });
      }
    }, 5000);
  }

  // ===== Export (SVG, PNG, JSON) =====
  function buildExportSvgString() {
    const { nodes, edges, nodeById } = state.layout;
    if (!nodes || nodes.length === 0) return null;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }

    const pad = 28;
    const width = Math.ceil(maxX - minX + pad * 2);
    const height = Math.ceil(maxY - minY + pad * 2);
    const ox = -minX + pad;
    const oy = -minY + pad;

    const svgParts = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
      `<rect width="${width}" height="${height}" fill="#FAF9F6"/>`,
      `<g transform="translate(${ox}, ${oy})">`
    ];

    // Edges
    for (const edge of edges) {
      const geom = computeEdgeGeometry(edge, nodeById, state.direction);
      if (!geom) continue;
      const dash = state.selectedNodeId === edge.target ? ` stroke-dasharray="6 4"` : "";
      const pillFill = state.selectedNodeId === edge.target ? "#FEF08A" : edge.isArrayEdge ? "#E9D5FF" : "#FFFFFF";
      const labelStr = truncateText(edge.label, 18);
      const pillW = Math.max(24, labelStr.length * 7.2 + 14);
      svgParts.push(`<path d="${geom.d}" fill="none" stroke="#1E1B2E" stroke-width="2.5" stroke-linecap="round"${dash}/>`);
      svgParts.push(
        `<rect x="${geom.labelX - pillW / 2}" y="${geom.labelY - 10}" width="${pillW}" height="20" rx="4" fill="${pillFill}" stroke="#1E1B2E" stroke-width="1.4"/>`
      );
      svgParts.push(
        `<text x="${geom.labelX}" y="${geom.labelY + 4}" text-anchor="middle" font-family="monospace" font-size="11" font-weight="800" fill="#111827">${escapeXml(labelStr)}</text>`
      );
    }

    // Nodes
    for (const n of nodes) {
      const headerFill = state.selectedNodeId === n.id
        ? "#FEF08A"
        : n.kind === "root"
          ? "#BAE6FD"
          : n.kind === "array" || n.kind === "schema"
            ? "#E9D5FF"
            : "#FFFFFF";

      // Offset brutal shadow
      svgParts.push(`<rect x="${n.x + 3}" y="${n.y + 3}" width="${n.width}" height="${n.height}" rx="12" fill="#000000"/>`);
      // Card body
      svgParts.push(`<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="12" fill="#FFFFFF" stroke="#000000" stroke-width="2"/>`);
      // Header
      svgParts.push(`<path d="M ${n.x + 1} ${n.y + HEADER_H} L ${n.x + 1} ${n.y + 11} Q ${n.x + 1} ${n.y + 1} ${n.x + 11} ${n.y + 1} L ${n.x + n.width - 11} ${n.y + 1} Q ${n.x + n.width - 1} ${n.y + 1} ${n.x + n.width - 1} ${n.y + 11} L ${n.x + n.width - 1} ${n.y + HEADER_H} Z" fill="${headerFill}"/>`);
      svgParts.push(`<line x1="${n.x}" y1="${n.y + HEADER_H}" x2="${n.x + n.width}" y2="${n.y + HEADER_H}" stroke="#000000" stroke-width="2"/>`);
      svgParts.push(`<text x="${n.x + 10}" y="${n.y + 19}" font-family="monospace" font-size="11.5" font-weight="800" fill="#111827">${escapeXml(truncateText(n.title, 22))}</text>`);
      svgParts.push(`<text x="${n.x + n.width - 10}" y="${n.y + 19}" text-anchor="end" font-family="monospace" font-size="10.5" font-weight="800" fill="#111827">${escapeXml(n.countBadge)}</text>`);

      n.rows.forEach((row, idx) => {
        const ry = n.y + HEADER_H + idx * ROW_H;
        if (idx > 0) {
          svgParts.push(`<line x1="${n.x + 2}" y1="${ry}" x2="${n.x + n.width - 2}" y2="${ry}" stroke="#E5E7EB" stroke-width="1"/>`);
        }
        if (row.kind === "empty") {
          svgParts.push(`<text x="${n.x + 10}" y="${ry + 16}" font-family="monospace" font-size="11" font-weight="700" fill="#52525B">${escapeXml(row.displayValue)}</text>`);
          return;
        }
        svgParts.push(`<text x="${n.x + 10}" y="${ry + 15.5}" font-family="monospace" font-size="11" font-weight="700" fill="#111827">${escapeXml(truncateText(row.keyDisplay, 16))}</text>`);
        let pillText = "";
        let pillFill = "#BBF7D0";
        if (row.kind === "schema_field") {
          pillText = `${row.schemaType} ${row.coverage}`;
          pillFill = row.schemaType === "number" ? "#BAE6FD" : row.schemaType === "boolean" ? "#E9D5FF" : row.schemaType === "null" ? "#FED7AA" : "#BBF7D0";
        } else if (row.childCountBadge) {
          pillText = row.childCountBadge;
          pillFill = row.valueType.includes("array") ? "#E9D5FF" : "#FFFFFF";
        } else if (row.valueType === "string") {
          pillText = truncateText(JSON.stringify(row.value), 18);
          pillFill = "#BBF7D0";
        } else if (row.valueType === "number") {
          pillText = String(row.value);
          pillFill = "#BAE6FD";
        } else if (row.valueType === "boolean") {
          pillText = row.value ? "true" : "false";
          pillFill = "#E9D5FF";
        } else {
          pillText = "null";
          pillFill = "#FED7AA";
        }
        const pw = Math.min(130, Math.max(26, pillText.length * 6.5 + 10));
        svgParts.push(`<rect x="${n.x + n.width - pw - 8}" y="${ry + 3}" width="${pw}" height="17" rx="4" fill="${pillFill}" stroke="#111827" stroke-width="0.8"/>`);
        svgParts.push(`<text x="${n.x + n.width - 13}" y="${ry + 15}" text-anchor="end" font-family="monospace" font-size="10.5" font-weight="700" fill="#111827">${escapeXml(pillText)}</text>`);
      });
    }

    svgParts.push("</g></svg>");
    return svgParts.join("");
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportSvg() {
    const svgStr = buildExportSvgString();
    if (!svgStr) return;
    downloadBlob(new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" }), "shared-memory-graph.svg");
  }

  function exportPng() {
    const svgStr = buildExportSvgString();
    if (!svgStr) return;
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#FAF9F6";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
      canvas.toBlob((blob) => {
        if (blob) downloadBlob(blob, "shared-memory-graph.png");
      }, "image/png");
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgStr);
  }

  function exportJson() {
    const text = JSON.stringify(state.json, null, 2);
    downloadBlob(new Blob([text], { type: "application/json" }), "shared-memory-snapshot.json");
  }

  // ===== Event Wiring =====
  function wireEvents() {
    // Contextual Help Strip
    const defaultHelp = el.helpText.textContent;
    document.querySelectorAll("[data-help]").forEach((node) => {
      node.addEventListener("mouseenter", () => {
        el.helpText.textContent = node.getAttribute("data-help") || defaultHelp;
      });
      node.addEventListener("mouseleave", () => {
        el.helpText.textContent = defaultHelp;
      });
    });

    el.dismissNoticeBtn.addEventListener("click", () => {
      el.narrowNotice.style.display = "none";
    });

    // API Key Auth
    el.apiKeyBtn.addEventListener("click", () => {
      el.apiKeyInput.value = state.apiKey;
      el.authPanel.classList.toggle("hidden");
      if (!el.authPanel.classList.contains("hidden")) el.apiKeyInput.focus();
    });

    el.closeAuthBtn.addEventListener("click", () => {
      el.authPanel.classList.add("hidden");
    });

    el.authForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      state.apiKey = el.apiKeyInput.value.trim();
      if (state.apiKey) localStorage.setItem(API_KEY_STORAGE, state.apiKey);
      else localStorage.removeItem(API_KEY_STORAGE);
      state.sourceMode = "redis";
      await fetchRedisMemory({ isManual: true });
    });

    el.useSampleInsteadBtn.addEventListener("click", () => {
      el.authPanel.classList.add("hidden");
      setStatus("SAMPLE MODE", "status-sample");
      state.collapsedPaths.clear();
      state.expandedSchemas.clear();
      state.selectedNodeId = "$";
      setJsonDocument(SAMPLE_DATA, "sample", new Map(), { fit: true });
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

    el.groupTreeBtn.addEventListener("click", () => {
      state.groupMode = "tree";
      el.groupTreeBtn.classList.add("active");
      el.groupFlatBtn.classList.remove("active");
      state.collapsedPaths.clear();
      state.expandedSchemas.clear();
      state.selectedNodeId = "$";
      rebuildFromCachedRedis({ fit: true });
    });

    el.groupFlatBtn.addEventListener("click", () => {
      state.groupMode = "flat";
      el.groupFlatBtn.classList.add("active");
      el.groupTreeBtn.classList.remove("active");
      state.collapsedPaths.clear();
      state.expandedSchemas.clear();
      state.selectedNodeId = "$";
      rebuildFromCachedRedis({ fit: true });
    });

    // Source JSON Header Actions
    el.loadRedisBtn.addEventListener("click", () => {
      exitEditMode();
      state.sourceMode = "redis";
      fetchRedisMemory({ isManual: true });
    });

    el.loadSampleBtn.addEventListener("click", () => {
      exitEditMode();
      setStatus("SAMPLE MODE", "status-sample");
      state.collapsedPaths.clear();
      state.expandedSchemas.clear();
      state.selectedNodeId = "$";
      setJsonDocument(SAMPLE_DATA, "sample", new Map(), { fit: true });
    });

    el.uploadJsonBtn.addEventListener("click", () => el.uploadFileInput.click());
    el.uploadFileInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        exitEditMode();
        state.collapsedPaths.clear();
        state.expandedSchemas.clear();
        state.selectedNodeId = "$";
        setStatus("LOCAL FILE", "status-sample");
        setJsonDocument(parsed, "custom", new Map(), { fit: true });
      } catch (err) {
        alert(`Invalid JSON file: ${err.message}`);
      } finally {
        el.uploadFileInput.value = "";
      }
    });

    el.clearJsonBtn.addEventListener("click", () => {
      exitEditMode();
      state.collapsedPaths.clear();
      state.expandedSchemas.clear();
      state.selectedNodeId = null;
      setJsonDocument({}, "custom", new Map(), { fit: true });
    });

    function enterEditMode() {
      state.isEditing = true;
      el.jsonEditor.value = JSON.stringify(state.json, null, 2);
      el.jsonEditorError.textContent = "";
      el.jsonViewer.classList.add("hidden");
      el.jsonEditorWrap.classList.remove("hidden");
      el.editToggleBtn.classList.add("is-active");
    }

    function exitEditMode() {
      state.isEditing = false;
      el.jsonViewer.classList.remove("hidden");
      el.jsonEditorWrap.classList.add("hidden");
      el.editToggleBtn.classList.remove("is-active");
    }

    el.editToggleBtn.addEventListener("click", () => {
      if (state.isEditing) exitEditMode();
      else enterEditMode();
    });

    el.formatEditorBtn.addEventListener("click", () => {
      try {
        const parsed = JSON.parse(el.jsonEditor.value);
        el.jsonEditor.value = JSON.stringify(parsed, null, 2);
        el.jsonEditorError.textContent = "";
      } catch (err) {
        el.jsonEditorError.textContent = err.message;
      }
    });

    el.applyEditorBtn.addEventListener("click", () => {
      try {
        const parsed = JSON.parse(el.jsonEditor.value);
        el.jsonEditorError.textContent = "";
        exitEditMode();
        state.collapsedPaths.clear();
        state.expandedSchemas.clear();
        state.selectedNodeId = "$";
        setStatus("CUSTOM JSON", "status-sample");
        setJsonDocument(parsed, "custom", new Map(), { fit: true });
      } catch (err) {
        el.jsonEditorError.textContent = err.message;
      }
    });

    // Full View Toggle
    el.fullViewBtn.addEventListener("click", () => {
      state.isFullView = !state.isFullView;
      el.workspaceShell.classList.toggle("is-full-view", state.isFullView);
      el.fullViewBtn.textContent = state.isFullView ? "↘ Exit full" : "↗ Full view";
      setTimeout(fitView, 60);
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && state.isFullView) {
        state.isFullView = false;
        el.workspaceShell.classList.remove("is-full-view");
        el.fullViewBtn.textContent = "↗ Full view";
        setTimeout(fitView, 60);
      }
    });

    // Source JSON line click -> select node
    el.jsonViewer.addEventListener("click", (e) => {
      const lineEl = e.target.closest(".json-line");
      if (!lineEl) return;
      const path = lineEl.dataset.path;
      if (!path) return;
      // Walk up path if primitive line clicked until we find a container in lineMap
      let target = path;
      if (!state.layout.nodeById.has(target)) {
        // Check if parent container is a node
        const dotIdx = Math.max(target.lastIndexOf("."), target.lastIndexOf("["));
        if (dotIdx > 0) target = target.slice(0, dotIdx);
      }
      if (state.layout.nodeById.has(target)) {
        state.selectedNodeId = target;
        renderGraphOnly();
        highlightSourceLineForNode(target, false);
        focusNode(target);
      }
    });

    // Draggable Split Resizer
    let resizing = false;
    el.splitResizer.addEventListener("mousedown", (e) => {
      resizing = true;
      el.splitResizer.classList.add("dragging");
      e.preventDefault();
    });
    window.addEventListener("mousemove", (e) => {
      if (!resizing) return;
      const rect = el.splitWorkspace.getBoundingClientRect();
      const rel = (e.clientX - rect.left) / rect.width;
      const leftFrac = Math.min(0.68, Math.max(0.22, rel));
      const rightFrac = 1 - leftFrac;
      el.splitWorkspace.style.gridTemplateColumns = `minmax(240px, ${leftFrac.toFixed(3)}fr) auto minmax(320px, ${rightFrac.toFixed(3)}fr)`;
    });
    window.addEventListener("mouseup", () => {
      if (resizing) {
        resizing = false;
        el.splitResizer.classList.remove("dragging");
      }
    });

    // Search
    el.searchInput.addEventListener("input", () => {
      state.searchQuery = el.searchInput.value;
      state.searchMatches = computeSearchMatches(state.searchQuery);
      state.searchIndex = state.searchMatches.length > 0 ? 0 : -1;
      updateSearchUi();
      if (state.searchIndex >= 0) {
        revealAndFocusMatch(state.searchMatches[0]);
      } else {
        renderGraphOnly();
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
      renderGraphOnly();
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

    // Canvas Pan & Zoom
    let panning = false;
    let didPanDrag = false;
    let panDown = { x: 0, y: 0 };
    let panStart = { x: 0, y: 0 };
    el.graphViewport.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (e.target.closest(".json-node, .canvas-controls, button, input")) return;
      panning = true;
      didPanDrag = false;
      panDown = { x: e.clientX, y: e.clientY };
      panStart = { x: e.clientX - state.transform.x, y: e.clientY - state.transform.y };
      el.graphViewport.classList.add("is-panning");
    });
    window.addEventListener("mousemove", (e) => {
      if (!panning) return;
      if (Math.hypot(e.clientX - panDown.x, e.clientY - panDown.y) > 4) {
        didPanDrag = true;
      }
      state.transform.x = e.clientX - panStart.x;
      state.transform.y = e.clientY - panStart.y;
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
        state.selectedNodeId = id;
        renderGraphOnly();
        return;
      }

      const schemaFoldBtn = e.target.closest("[data-schema-fold]");
      if (schemaFoldBtn) {
        const id = schemaFoldBtn.getAttribute("data-schema-fold");
        state.expandedSchemas.delete(id);
        state.selectedNodeId = id;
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
        }
        state.selectedNodeId = targetId;
        renderGraphOnly();
        highlightSourceLineForNode(targetId);
        focusNode(targetId);
        return;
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

    // Collapse All / Expand All
    el.collapseAllBtn.addEventListener("click", () => {
      if (state.collapsedPaths.size > 0) {
        state.collapsedPaths.clear();
      } else {
        for (const n of state.layout.nodes) {
          if (n.id !== "$" && n.canCollapse) {
            state.collapsedPaths.add(n.id);
          }
        }
        // If only root has direct collapsible children, collapse root's children; fallback to root
        if (state.collapsedPaths.size === 0 && state.layout.nodeById.get("$")?.canCollapse) {
          state.collapsedPaths.add("$");
        }
      }
      renderGraphOnly();
      fitView();
    });

    // Export Dropdown
    el.exportMenuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpen = !el.exportMenu.classList.contains("hidden");
      el.exportMenu.classList.toggle("hidden", isOpen);
      el.exportMenuBtn.setAttribute("aria-expanded", String(!isOpen));
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".export-wrap")) {
        el.exportMenu.classList.add("hidden");
        el.exportMenuBtn.setAttribute("aria-expanded", "false");
      }
    });
    el.exportSvgBtn.addEventListener("click", () => {
      el.exportMenu.classList.add("hidden");
      exportSvg();
    });
    el.exportPngBtn.addEventListener("click", () => {
      el.exportMenu.classList.add("hidden");
      exportPng();
    });
    el.exportJsonBtn.addEventListener("click", () => {
      el.exportMenu.classList.add("hidden");
      exportJson();
    });
  }

  // ===== Boot =====
  async function init() {
    wireEvents();
    const ok = await fetchRedisMemory({ isManual: true });
    if (!ok) {
      const prevBadge = el.connBadge.textContent;
      const prevCls = el.connBadge.className;
      // Show rich sample graph immediately in background so the UI is usable even before API key is entered
      state.selectedNodeId = "$";
      setJsonDocument(SAMPLE_DATA, "sample", new Map(), { fit: true });
      el.connBadge.textContent = prevBadge;
      el.connBadge.className = prevCls;
    }
    startAutoRefresh();
  }

  init();
})();
