// DSH supplies require inside the generated module factory.
const { createElement: h, Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } = require('react');
let P = {};
try { P = require('@deepseek-ai/dsh-client-ui-primitives/client'); } catch { /* fall back to plain controls */ }

export { useEffect, useState, useSyncExternalStore, h, Fragment, P, useMemo, useRef };
