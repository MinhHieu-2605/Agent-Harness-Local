# File type icons

Individual TSX wrappers expose stable IDs through index.ts. Geometry comes from react-icons (Simple Icons and VS Code Codicons); color tokens and fill rules live in styles/file-icons.css and tokens.css. Display size is 16px in the file tree. Filename/extension matching is separate in config/file-icons.config.ts and core/utils/getFileIcon.util.ts.

React Icons: https://github.com/react-icons/react-icons (MIT).
Simple Icons: https://github.com/simple-icons/simple-icons (CC0-1.0).
VS Code Codicons: Microsoft Corporation, https://github.com/microsoft/vscode-codicons (CC BY 4.0). Icons are used without geometry changes; CSS sets display color/size. Combined upstream license notices are distributed in licenses/react-icons.txt with the desktop app.
