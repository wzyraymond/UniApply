export type ClimateBucket = "cold" | "mild" | "warm" | "hot";

export type RankingInfo = {
  source: string;
  year: string;
  value: number | null;
};

export type MetricSet = {
  academic: number;
  safety: number;
  value: number;
  employment: number;
  internship: number;
  weather: number;
};

export type WeatherProfile = {
  type: ClimateBucket;
  highC: number;
  lowC: number;
  humidity: number;
};

export type SeasonProfile = {
  spring: number;
  summer: number;
  autumn: number;
  winter: number;
};

export type UniversityRecord = {
  id: string;
  name: string;
  nameZh?: string;
  shortName: string;
  country: string;
  countryZh?: string;
  countryCode: string;
  city: string;
  cityZh?: string;
  searchAliases?: string[];
  coordinates: {
    lat: number;
    lon: number;
  };
  ranking: RankingInfo;
  metrics: MetricSet;
  climate: ClimateBucket;
  weather: WeatherProfile;
  seasons: SeasonProfile;
  tuitionUsd: number[];
  strongMajors: string[];
  nobelLaureates: number;
  admissionDifficulty: number;
  chineseStudentShare: number;
  chineseFriendly: number;
  cityPopulation: number;
  schoolPopulation: number;
  studentFacultyRatio: number;
  gdpPerCapitaUsd: number;
  cityDevelopment: number;
  cityIndustries: string[];
  localCompanies: string[];
  fitAdvice: string;
  intro: string;
  dataQuality?: {
    coordinates: string;
    ranking: string;
    generatedAt: string;
  };
};

export type UniversityDataset = {
  metadata: {
    generatedAt: string;
    count: number;
    sources: string[];
    notes: string[];
  };
  universities: UniversityRecord[];
};

export type ScoreDimension = keyof MetricSet | "overall";
