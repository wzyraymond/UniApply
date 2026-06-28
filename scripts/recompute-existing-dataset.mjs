import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const INPUT_PATH = path.resolve(__dirname, "..", "src", "data", "universities.json");
const WEATHER_START_DATE = "2025-01-01";
const WEATHER_END_DATE = "2025-12-31";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function sum(values) {
  return values.reduce((acc, value) => acc + value, 0);
}

function average(values) {
  if (values.length === 0) return 0;
  return sum(values) / values.length;
}

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = clamp(Math.round((sorted.length - 1) * p), 0, sorted.length - 1);
  return sorted[index];
}

function normalizePercentages(values) {
  const total = sum(values);
  if (total <= 0) {
    return { spring: 25, summer: 25, autumn: 25, winter: 25 };
  }
  const scaled = values.map((value) => Math.max(1, Math.round((value / total) * 100)));
  let diff = 100 - sum(scaled);
  while (diff !== 0) {
    const idx = scaled.indexOf(Math.max(...scaled));
    if (idx < 0) break;
    scaled[idx] += diff > 0 ? 1 : -1;
    diff = 100 - sum(scaled);
  }
  return {
    spring: scaled[0],
    summer: scaled[1],
    autumn: scaled[2],
    winter: scaled[3],
  };
}

function seasonIndexFromTemperature(meanTemp) {
  if (meanTemp <= 7) return 3; // winter
  if (meanTemp <= 16) return 0; // spring
  if (meanTemp <= 24) return 2; // autumn
  return 1; // summer
}

function climateBucketFromAnnualTemp(annualTemp) {
  if (annualTemp < 8) return "cold";
  if (annualTemp < 16) return "mild";
  if (annualTemp < 24) return "warm";
  return "hot";
}

function fallbackWeatherFromLatitude(lat) {
  const abs = Math.abs(lat);
  if (abs >= 52) {
    return {
      climate: "cold",
      weatherScore: 62,
      highC: 11,
      lowC: -6,
      humidity: 70,
      seasons: { spring: 23, summer: 28, autumn: 22, winter: 27 },
    };
  }
  if (abs >= 37) {
    return {
      climate: "mild",
      weatherScore: 74,
      highC: 24,
      lowC: 2,
      humidity: 64,
      seasons: { spring: 27, summer: 27, autumn: 25, winter: 21 },
    };
  }
  if (abs >= 23) {
    return {
      climate: "warm",
      weatherScore: 79,
      highC: 31,
      lowC: 12,
      humidity: 62,
      seasons: { spring: 30, summer: 32, autumn: 23, winter: 15 },
    };
  }
  return {
    climate: "hot",
    weatherScore: 70,
    highC: 34,
    lowC: 20,
    humidity: 74,
    seasons: { spring: 25, summer: 41, autumn: 22, winter: 12 },
  };
}

async function fetchWeather(lat, lon) {
  const url =
    "https://archive-api.open-meteo.com/v1/archive?" +
    `latitude=${lat}&longitude=${lon}&start_date=${WEATHER_START_DATE}` +
    `&end_date=${WEATHER_END_DATE}` +
    "&daily=temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,relative_humidity_2m_mean,shortwave_radiation_sum" +
    "&timezone=auto";

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }
  const data = await response.json();
  const daily = data.daily ?? {};
  const time = daily.time ?? [];
  const tempMax = (daily.temperature_2m_max ?? []).filter((value) => Number.isFinite(value));
  const tempMin = (daily.temperature_2m_min ?? []).filter((value) => Number.isFinite(value));
  const tempMean = daily.temperature_2m_mean ?? [];
  const precip = daily.precipitation_sum ?? [];
  const humidityRaw = daily.relative_humidity_2m_mean ?? [];
  const humidity = humidityRaw.filter((value) => Number.isFinite(value));
  const radiation = daily.shortwave_radiation_sum ?? [];

  if (time.length === 0 || tempMax.length === 0 || tempMin.length === 0) {
    throw new Error("daily weather payload is empty");
  }

  const seasonalScores = [0, 0, 0, 0];
  const comfortScores = [];

  for (let i = 0; i < time.length; i += 1) {
    const mean = Number(tempMean[i]);
    const rain = Number(precip[i] ?? 0);
    const rad = Number(radiation[i] ?? 0);
    const hum = Number(humidityRaw[i] ?? 0);
    if (!Number.isFinite(mean)) continue;
    const season = seasonIndexFromTemperature(mean);
    const comfort = clamp(
      100 -
        Math.abs(mean - 20) * 2.2 -
        rain * 0.85 +
        Math.min(rad, 24) * 0.75 -
        Math.abs(hum - 58) * 0.16,
      5,
      120,
    );
    seasonalScores[season] += 1;
    comfortScores.push(comfort);
  }

  const annualMeanTemp = average(tempMean.filter((value) => Number.isFinite(value)));
  return {
    climate: climateBucketFromAnnualTemp(annualMeanTemp),
    weatherScore: clamp(Math.round(average(comfortScores)), 50, 96),
    highC: Math.round(percentile(tempMax, 0.92)),
    lowC: Math.round(percentile(tempMin, 0.08)),
    humidity: clamp(Math.round(average(humidity)), 35, 93),
    seasons: normalizePercentages(seasonalScores),
  };
}

function rankToAcademic(rank) {
  if (!Number.isFinite(rank) || rank <= 0) return 72;
  if (rank <= 10) return clamp(Math.round(97 - (rank - 1) * 1.05), 45, 99);
  if (rank <= 50) return clamp(Math.round(88 - (rank - 10) * 0.52), 45, 99);
  if (rank <= 120) return clamp(Math.round(67 - (rank - 50) * 0.2), 45, 99);
  if (rank <= 300) return clamp(Math.round(53 - (rank - 120) * 0.055), 34, 99);
  if (rank <= 600) return clamp(Math.round(43 - (rank - 300) * 0.03), 30, 99);
  return 28;
}

async function main() {
  const input = JSON.parse(await fs.readFile(INPUT_PATH, "utf8"));
  const universities = input.universities ?? [];
  const weatherCache = new Map();

  for (let i = 0; i < universities.length; i += 1) {
    const university = universities[i];
    const coord = university.coordinates ?? {};
    const lat = Number(coord.lat);
    const lon = Number(coord.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      continue;
    }

    const weatherKey = `${lat.toFixed(2)}_${lon.toFixed(2)}`;
    let weatherProfile = weatherCache.get(weatherKey);
    if (!weatherProfile) {
      try {
        weatherProfile = await fetchWeather(lat, lon);
      } catch {
        weatherProfile = fallbackWeatherFromLatitude(lat);
      }
      weatherCache.set(weatherKey, weatherProfile);
      await sleep(70);
    }

    const rankValue = Number(university.ranking?.value ?? NaN);
    university.metrics = university.metrics ?? {};
    university.metrics.academic = rankToAcademic(rankValue);
    university.metrics.weather = weatherProfile.weatherScore;
    university.climate = weatherProfile.climate;
    university.weather = {
      type: weatherProfile.climate,
      highC: weatherProfile.highC,
      lowC: weatherProfile.lowC,
      humidity: weatherProfile.humidity,
    };
    university.seasons = weatherProfile.seasons;
  }

  input.metadata = {
    ...(input.metadata ?? {}),
    generatedAt: new Date().toISOString(),
    notes: [
      ...(input.metadata?.notes ?? []),
      "Local refresh: academic score curve and weather/season profile recalculated from Open-Meteo archive data.",
    ],
  };

  await fs.writeFile(INPUT_PATH, JSON.stringify(input, null, 2), "utf8");
  console.log(`Refreshed ${universities.length} university records in ${INPUT_PATH}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
