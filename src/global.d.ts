declare global {
  type AiSettings = import("./types/ai").AiSettings;
  type AiTaskRequest = import("./types/ai").AiTaskRequest;
  type AiTaskResponse<T = unknown> = import("./types/ai").AiTaskResponse<T>;

  type DesktopArchiveDirectories = {
    profile: string;
    schools: string;
    timeline: string;
    essays: string;
    submissions: string;
    summary: string;
  };

  interface Window {
    desktop?: {
      platform: string;
      appVersion: string;
      chromeVersion: string;
      chooseDirectory: () => Promise<{ canceled: boolean; path?: string }>;
      ensureArchiveStructure: (
        selectedPath: string,
      ) => Promise<{ rootPath: string; directories: DesktopArchiveDirectories }>;
      writeTextFile: (payload: {
        filePath: string;
        content: string;
      }) => Promise<{ ok: boolean; filePath: string }>;
      pickEssayFiles: () => Promise<{
        canceled: boolean;
        files: Array<{ sourcePath: string; fileName: string }>;
      }>;
      importEssayFile: (payload: {
        rootPath: string;
        sourcePath: string;
        targetFileName?: string;
      }) => Promise<{ storedPath: string; fileName: string }>;
      importEssayBlob: (payload: {
        rootPath: string;
        sourceFileName: string;
        data: ArrayBuffer | Uint8Array | number[] | string;
        targetFileName?: string;
      }) => Promise<{ storedPath: string; fileName: string }>;
      importResultFile: (payload: {
        rootPath: string;
        sourcePath: string;
        targetFileName?: string;
      }) => Promise<{ storedPath: string; fileName: string }>;
      importResultBlob: (payload: {
        rootPath: string;
        sourceFileName: string;
        data: ArrayBuffer | Uint8Array | number[] | string;
        targetFileName?: string;
      }) => Promise<{ storedPath: string; fileName: string }>;
      renameFile: (payload: {
        filePath: string;
        newName: string;
      }) => Promise<{ filePath: string; fileName: string }>;
      deleteFile: (payload: {
        filePath: string;
      }) => Promise<{ ok: boolean; deleted: boolean }>;
      exportReportPdf: (payload: {
        html: string;
        defaultDir?: string;
        defaultFileName?: string;
      }) => Promise<{ canceled: boolean; filePath?: string }>;
      loadAiSettings: () => Promise<AiSettings>;
      saveAiSettings: (payload: AiSettings) => Promise<AiSettings>;
      runAiTask: <T = unknown>(payload: AiTaskRequest) => Promise<AiTaskResponse<T>>;
    };
    editorTool?: {
      loadState: () => Promise<{
        metadata: {
          generatedAt?: string;
          count?: number;
          notes?: string[];
        };
        universities: import("./types/university").UniversityRecord[];
        algorithmTexts: {
          metricScores: string;
          overallScore: string;
          matching: string;
        };
        buildInfo: {
          distAsset: string | null;
          distBuiltAt: string | null;
        };
      }>;
      previewSchool: (payload: {
        school: import("./types/university").UniversityRecord;
        metricScoresText?: string;
        overallScoreText?: string;
      }) => Promise<{
        metrics: import("./types/university").MetricSet;
        overall: number;
      }>;
      saveSchool: (payload: {
        school: import("./types/university").UniversityRecord;
      }) => Promise<{
        savedSchoolId: string;
        syncedTargets: string[];
        buildLog: string;
        state: {
          metadata: {
            generatedAt?: string;
            count?: number;
            notes?: string[];
          };
          universities: import("./types/university").UniversityRecord[];
          algorithmTexts: {
            metricScores: string;
            overallScore: string;
            matching: string;
          };
          buildInfo: {
            distAsset: string | null;
            distBuiltAt: string | null;
          };
        };
      }>;
      saveMetadata: (payload: {
        metadataText: string;
      }) => Promise<{
        syncedTargets: string[];
        buildLog: string;
        state: {
          metadata: {
            generatedAt?: string;
            count?: number;
            notes?: string[];
          };
          universities: import("./types/university").UniversityRecord[];
          algorithmTexts: {
            metricScores: string;
            overallScore: string;
            matching: string;
          };
          buildInfo: {
            distAsset: string | null;
            distBuiltAt: string | null;
          };
        };
      }>;
      saveAlgorithms: (payload: {
        metricScoresText: string;
        overallScoreText: string;
        matchingText: string;
      }) => Promise<{
        syncedTargets: string[];
        buildLog: string;
        state: {
          metadata: {
            generatedAt?: string;
            count?: number;
            notes?: string[];
          };
          universities: import("./types/university").UniversityRecord[];
          algorithmTexts: {
            metricScores: string;
            overallScore: string;
            matching: string;
          };
          buildInfo: {
            distAsset: string | null;
            distBuiltAt: string | null;
          };
        };
      }>;
      recomputeAll: () => Promise<{
        syncedTargets: string[];
        buildLog: string;
        state: {
          metadata: {
            generatedAt?: string;
            count?: number;
            notes?: string[];
          };
          universities: import("./types/university").UniversityRecord[];
          algorithmTexts: {
            metricScores: string;
            overallScore: string;
            matching: string;
          };
          buildInfo: {
            distAsset: string | null;
            distBuiltAt: string | null;
          };
        };
      }>;
    };
  }
}

export {};
