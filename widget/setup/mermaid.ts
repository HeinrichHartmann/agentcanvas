// Managed file (overwritten on every run). A plain dark Mermaid style: Mermaid's own "base" theme
// (the only one that honours every theme variable) with a standard dark palette. No node glow, and
// the edge labels sit on the slide background instead of a grey box.
// (A plain function: defineMermaidSetup is just an identity helper, and @slidev/types is not importable from a board.)
export default () => ({
  theme: 'base',
  // SVG text labels: measured and drawn by the same engine, so a label can never be clipped by a font mismatch.
  htmlLabels: false,
  flowchart: { htmlLabels: false },
  themeVariables: {
    darkMode: true,
    background: '#121212',
    primaryColor: '#1f2020',
    primaryTextColor: '#e6e6e6',
    primaryBorderColor: '#8a8f98',
    secondaryColor: '#262829',
    tertiaryColor: '#1b1d22',
    lineColor: '#b5b9c0',
    textColor: '#e6e6e6',
    mainBkg: '#1f2020',
    nodeBorder: '#8a8f98',
    clusterBkg: '#1b1d22',
    clusterBorder: '#3a3d44',
    edgeLabelBackground: '#121212',
    labelBackground: '#121212',
    dropShadow: 'none',
  },
})
