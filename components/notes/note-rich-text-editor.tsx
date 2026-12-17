import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform, TextInput, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { RichTextBlock, RichTextSize } from '@/data/notes-types';
import {
  generateUuid,
  plainTextToRichTextBlocks,
  richTextBlocksToPlainText,
} from '@/lib/notes-helpers';

export type RichTextSelectionState = {
  bold: boolean;
  italic: boolean;
  size: RichTextSize;
};

export type NoteRichTextEditorHandle = {
  toggleBold: () => void;
  toggleItalic: () => void;
  setBlockSize: (size: RichTextSize) => void;
  focus: () => void;
  blur: () => void;
};

type NoteRichTextEditorProps = {
  noteId: string;
  blocks: RichTextBlock[];
  /** Increment when external remote edits arrive so WebView refreshes without clobbering local cursor. */
  externalSyncKey: number;
  editable: boolean;
  textColor: string;
  mutedColor: string;
  backgroundColor: string;
  accentColor: string;
  onChangeBlocks: (blocks: RichTextBlock[]) => void;
  onSelectionChange?: (selection: RichTextSelectionState) => void;
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function blocksToEditorHtml(blocks: RichTextBlock[]): string {
  if (!blocks || blocks.length === 0) {
    return '<div class="rt-block rt-md"><br></div>';
  }
  return blocks
    .map((block) => {
      const sizeClass =
        block.size === 'sm' || block.size === 'lg' || block.size === 'xl'
          ? `rt-${block.size}`
          : 'rt-md';
      const inner = block.spans
        .map((span) => {
          let html = escapeHtml(span.text);
          if (span.italic) html = `<i>${html}</i>`;
          if (span.bold) html = `<b>${html}</b>`;
          return html;
        })
        .join('');
      return `<div class="rt-block ${sizeClass}">${inner || '<br>'}</div>`;
    })
    .join('');
}

function buildOfflineEditorHtml(params: {
  initialHtml: string;
  editable: boolean;
  textColor: string;
  mutedColor: string;
  backgroundColor: string;
  accentColor: string;
}): string {
  const initialJson = JSON.stringify(params.initialHtml);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0;
    padding: 0;
    background: ${params.backgroundColor};
    color: ${params.textColor};
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    overflow-x: hidden;
  }
  #editor {
    min-height: 220px;
    outline: none;
    word-wrap: break-word;
    overflow-wrap: break-word;
    caret-color: ${params.accentColor};
    padding: 2px 0 36px 0;
    line-height: 1.55;
    font-size: 15px;
  }
  #editor:empty::before {
    content: attr(data-placeholder);
    color: ${params.mutedColor};
    opacity: 0.72;
    pointer-events: none;
  }
  .rt-block { margin: 0 0 4px 0; white-space: pre-wrap; }
  .rt-sm { font-size: 13px; line-height: 1.45; }
  .rt-md { font-size: 15px; line-height: 1.55; }
  .rt-lg { font-size: 18px; line-height: 1.4; font-weight: 700; }
  .rt-xl { font-size: 22px; line-height: 1.3; font-weight: 800; }
  b, strong { font-weight: 700; }
  i, em { font-style: italic; }
</style>
</head>
<body>
<div id="editor" contenteditable="${params.editable ? 'true' : 'false'}" data-placeholder="Take a note..." spellcheck="true"></div>
<script>
(function() {
  var editor = document.getElementById('editor');
  editor.innerHTML = ${initialJson};
  var BLOCK_TAGS = { DIV:1, P:1, LI:1, H1:1, H2:1, H3:1, H4:1, H5:1, H6:1, BLOCKQUOTE:1, PRE:1 };
  var changeTimer = null;

  function post(payload) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    }
  }

  function detectSizeClass(el) {
    if (!el || !el.classList) return 'md';
    if (el.classList.contains('rt-xl')) return 'xl';
    if (el.classList.contains('rt-lg')) return 'lg';
    if (el.classList.contains('rt-sm')) return 'sm';
    return 'md';
  }

  function serializeEditor() {
    var blocks = [];
    var currentSpans = [];
    var currentSize = 'md';

    function pushSpan(text, bold, italic) {
      if (!text) return;
      var last = currentSpans[currentSpans.length - 1];
      if (last && Boolean(last.bold) === Boolean(bold) && Boolean(last.italic) === Boolean(italic)) {
        last.text += text;
      } else {
        var s = { text: text };
        if (bold) s.bold = true;
        if (italic) s.italic = true;
        currentSpans.push(s);
      }
    }

    function flushBlock(force) {
      if (currentSpans.length > 0 || force) {
        blocks.push({
          size: currentSize,
          spans: currentSpans.length > 0 ? currentSpans : [{ text: '' }]
        });
      }
      currentSpans = [];
      currentSize = 'md';
    }

    function walkInline(node, bold, italic) {
      if (node.nodeType === 3) {
        var raw = (node.nodeValue || '').replace(/\\u00a0/g, ' ');
        var parts = raw.split(/\\r?\\n/);
        for (var i = 0; i < parts.length; i++) {
          if (i > 0) flushBlock(true);
          pushSpan(parts[i], bold, italic);
        }
        return;
      }
      if (node.nodeType !== 1) return;
      var tag = node.tagName;
      if (tag === 'BR') {
        flushBlock(true);
        return;
      }
      var nextBold = bold || tag === 'B' || tag === 'STRONG';
      var nextItalic = italic || tag === 'I' || tag === 'EM';
      if (BLOCK_TAGS[tag]) {
        if (currentSpans.length > 0) flushBlock(false);
        currentSize = detectSizeClass(node);
        var hasMeaningfulChild = false;
        for (var c = 0; c < node.childNodes.length; c++) {
          var child = node.childNodes[c];
          if (child.nodeType === 1 && child.tagName === 'BR' && node.childNodes.length === 1) {
            continue;
          }
          hasMeaningfulChild = true;
          walkInline(child, nextBold, nextItalic);
        }
        flushBlock(!hasMeaningfulChild || currentSpans.length > 0);
        return;
      }
      for (var j = 0; j < node.childNodes.length; j++) {
        walkInline(node.childNodes[j], nextBold, nextItalic);
      }
    }

    for (var k = 0; k < editor.childNodes.length; k++) {
      walkInline(editor.childNodes[k], false, false);
    }
    if (currentSpans.length > 0) flushBlock(false);
    if (blocks.length === 0) {
      blocks.push({ size: 'md', spans: [{ text: '' }] });
    }
    return blocks;
  }

  function measureHeight() {
    return Math.max(220, Math.ceil(editor.scrollHeight + 12));
  }

  function getActiveBlockElement() {
    var sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    var node = sel.anchorNode;
    while (node && node !== editor) {
      if (node.nodeType === 1 && BLOCK_TAGS[node.tagName]) return node;
      node = node.parentNode;
    }
    return null;
  }

  function emitSelection() {
    var bold = false;
    var italic = false;
    try { bold = document.queryCommandState('bold'); } catch (e) {}
    try { italic = document.queryCommandState('italic'); } catch (e) {}
    var blockEl = getActiveBlockElement();
    var size = detectSizeClass(blockEl);
    post({ type: 'selection', bold: bold, italic: italic, size: size });
  }

  function emitChange(immediate) {
    var run = function() {
      post({ type: 'change', blocks: serializeEditor(), height: measureHeight() });
    };
    if (changeTimer) clearTimeout(changeTimer);
    if (immediate) run();
    else changeTimer = setTimeout(run, 60);
  }

  editor.addEventListener('input', function() {
    emitChange(false);
    emitSelection();
  });

  document.addEventListener('selectionchange', emitSelection);

  if (window.ResizeObserver) {
    var ro = new ResizeObserver(function() {
      post({ type: 'height', height: measureHeight() });
    });
    ro.observe(editor);
  }

  window.__notesEditorApi = {
    toggleBold: function() {
      editor.focus();
      document.execCommand('bold');
      emitSelection();
      emitChange(true);
    },
    toggleItalic: function() {
      editor.focus();
      document.execCommand('italic');
      emitSelection();
      emitChange(true);
    },
    setBlockSize: function(size) {
      editor.focus();
      var cls = 'rt-' + size;
      var blockEl = getActiveBlockElement();
      if (blockEl && blockEl !== editor) {
        blockEl.classList.remove('rt-sm', 'rt-md', 'rt-lg', 'rt-xl');
        blockEl.classList.add('rt-block', cls);
      } else {
        document.execCommand('formatBlock', false, 'div');
        var nextBlock = getActiveBlockElement();
        if (nextBlock && nextBlock !== editor) {
          nextBlock.classList.remove('rt-sm', 'rt-md', 'rt-lg', 'rt-xl');
          nextBlock.classList.add('rt-block', cls);
        } else {
          var div = document.createElement('div');
          div.className = 'rt-block ' + cls;
          div.innerHTML = editor.innerHTML || '<br>';
          editor.innerHTML = '';
          editor.appendChild(div);
        }
      }
      emitSelection();
      emitChange(true);
    },
    setTheme: function(bg, fg, muted, accent, editable) {
      document.documentElement.style.background = bg;
      document.body.style.background = bg;
      document.body.style.color = fg;
      editor.style.caretColor = accent;
      var nextEditable = editable ? 'true' : 'false';
      if (editor.getAttribute('contenteditable') !== nextEditable) {
        editor.setAttribute('contenteditable', nextEditable);
      }
    },
    setContent: function(html) {
      if (editor.innerHTML !== html) {
        editor.innerHTML = html;
      }
      post({ type: 'height', height: measureHeight() });
    },
    focus: function() {
      editor.focus();
    },
    blur: function() {
      if (changeTimer) {
        emitChange(true);
      }
      editor.blur();
      if (document.activeElement && document.activeElement.blur) {
        document.activeElement.blur();
      }
    }
  };

  setTimeout(function() {
    post({ type: 'height', height: measureHeight() });
  }, 50);
})();
</script>
</body>
</html>`;
}

export const NoteRichTextEditor = forwardRef<NoteRichTextEditorHandle, NoteRichTextEditorProps>(
  function NoteRichTextEditor(
    {
      noteId,
      blocks,
      externalSyncKey,
      editable,
      textColor,
      mutedColor,
      backgroundColor,
      accentColor,
      onChangeBlocks,
      onSelectionChange,
    },
    ref
  ) {
    const webViewRef = useRef<WebView>(null);
    const webFallbackInputRef = useRef<TextInput>(null);
    const [editorHeight, setEditorHeight] = useState(240);
    const isWebViewReadyRef = useRef(false);
    const lastSyncedKeyRef = useRef(0);
    const latestBlocksRef = useRef(blocks);
    latestBlocksRef.current = blocks;

    // Freeze initial HTML per note mount so typing never reloads the WebView
    const initialHtml = useMemo(
      () =>
        buildOfflineEditorHtml({
          initialHtml: blocksToEditorHtml(blocks),
          editable,
          textColor,
          mutedColor,
          backgroundColor,
          accentColor,
        }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [noteId]
    );

    const injectApiCall = useCallback((script: string) => {
      webViewRef.current?.injectJavaScript(`
        (function() {
          if (window.__notesEditorApi) {
            ${script}
          }
        })();
        true;
      `);
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        toggleBold: () => injectApiCall('window.__notesEditorApi.toggleBold();'),
        toggleItalic: () => injectApiCall('window.__notesEditorApi.toggleItalic();'),
        setBlockSize: (size: RichTextSize) =>
          injectApiCall(`window.__notesEditorApi.setBlockSize(${JSON.stringify(size)});`),
        focus: () => {
          if (Platform.OS === 'web') {
            webFallbackInputRef.current?.focus();
          } else {
            injectApiCall('window.__notesEditorApi.focus();');
          }
        },
        blur: () => {
          if (Platform.OS === 'web') {
            webFallbackInputRef.current?.blur();
          } else {
            injectApiCall('window.__notesEditorApi.blur();');
          }
        },
      }),
      [injectApiCall]
    );

    // Live-sync theme & note color without reloading WebView or dropping selection
    useEffect(() => {
      if (!isWebViewReadyRef.current) return;
      injectApiCall(
        `window.__notesEditorApi.setTheme(${JSON.stringify(backgroundColor)}, ${JSON.stringify(
          textColor
        )}, ${JSON.stringify(mutedColor)}, ${JSON.stringify(accentColor)}, ${JSON.stringify(
          editable
        )});`
      );
    }, [backgroundColor, textColor, mutedColor, accentColor, editable, injectApiCall]);

    // Sync external Realtime/mode-switch content updates into WebView
    useEffect(() => {
      if (externalSyncKey === 0 || !isWebViewReadyRef.current) return;
      lastSyncedKeyRef.current = externalSyncKey;
      const html = blocksToEditorHtml(latestBlocksRef.current);
      injectApiCall(`window.__notesEditorApi.setContent(${JSON.stringify(html)});`);
    }, [externalSyncKey, injectApiCall]);

    const handleMessage = useCallback(
      (event: WebViewMessageEvent) => {
        try {
          const msg = JSON.parse(event.nativeEvent.data) as {
            type?: string;
            blocks?: Array<{ size?: string; spans?: Array<{ text?: string; bold?: boolean; italic?: boolean }> }>;
            height?: number;
            bold?: boolean;
            italic?: boolean;
            size?: RichTextSize;
          };

          if (typeof msg.height === 'number' && msg.height >= 200) {
            setEditorHeight(Math.min(msg.height, 4000));
          }

          if (msg.type === 'selection' && onSelectionChange) {
            onSelectionChange({
              bold: Boolean(msg.bold),
              italic: Boolean(msg.italic),
              size:
                msg.size === 'sm' || msg.size === 'lg' || msg.size === 'xl'
                  ? msg.size
                  : 'md',
            });
          }

          if (msg.type === 'change' && Array.isArray(msg.blocks)) {
            const nextBlocks: RichTextBlock[] = msg.blocks.map((b) => ({
              id: generateUuid(),
              size:
                b.size === 'sm' || b.size === 'lg' || b.size === 'xl' ? b.size : 'md',
              spans:
                Array.isArray(b.spans) && b.spans.length > 0
                  ? b.spans.map((s) => ({
                      text: typeof s.text === 'string' ? s.text : '',
                      ...(s.bold ? { bold: true } : {}),
                      ...(s.italic ? { italic: true } : {}),
                    }))
                  : [{ text: '' }],
            }));
            onChangeBlocks(nextBlocks);
          }
        } catch {
          // Ignore malformed bridge messages
        }
      },
      [onChangeBlocks, onSelectionChange]
    );

    if (Platform.OS === 'web') {
      return (
        <TextInput
          ref={webFallbackInputRef}
          multiline
          editable={editable}
          value={richTextBlocksToPlainText(blocks)}
          onChangeText={(text) => onChangeBlocks(plainTextToRichTextBlocks(text))}
          placeholder="Take a note..."
          placeholderTextColor={mutedColor}
          style={{ color: textColor, minHeight: 220, textAlignVertical: 'top' }}
          className="text-[15px] leading-6"
        />
      );
    }

    return (
      <View style={{ height: editorHeight, backgroundColor }}>
        <WebView
          key={noteId}
          ref={webViewRef}
          source={{ html: initialHtml }}
          originWhitelist={['*']}
          scrollEnabled={false}
          hideKeyboardAccessoryView
          keyboardDisplayRequiresUserAction={false}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          style={{ flex: 1, backgroundColor }}
          onLoadEnd={() => {
            isWebViewReadyRef.current = true;
            injectApiCall(
              `window.__notesEditorApi.setTheme(${JSON.stringify(backgroundColor)}, ${JSON.stringify(
                textColor
              )}, ${JSON.stringify(mutedColor)}, ${JSON.stringify(accentColor)}, ${JSON.stringify(
                editable
              )});`
            );
            if (externalSyncKey > lastSyncedKeyRef.current) {
              lastSyncedKeyRef.current = externalSyncKey;
              const html = blocksToEditorHtml(latestBlocksRef.current);
              injectApiCall(`window.__notesEditorApi.setContent(${JSON.stringify(html)});`);
            }
          }}
          onMessage={handleMessage}
        />
      </View>
    );
  }
);
