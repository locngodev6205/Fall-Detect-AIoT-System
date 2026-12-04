const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const existingBlockList = config.resolver.blockList;

// Native build output and the local Gradle cache contain no JavaScript modules.
// Keeping them out of Metro's file map also avoids exhausting Linux watchers.
config.resolver.blockList = [
  ...(Array.isArray(existingBlockList)
    ? existingBlockList
    : existingBlockList
      ? [existingBlockList]
      : []),
  /[/\\]\.build-cache(?:[/\\]|$)/,
  /[/\\]android[/\\](?:build|\.gradle|\.cxx)(?:[/\\]|$)/,
  /[/\\]android[/\\]app[/\\](?:build|\.cxx)(?:[/\\]|$)/,
];

module.exports = config;
