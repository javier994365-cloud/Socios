"use client";

import { Palette } from "lucide-react";
import { useEffect, useState } from "react";

export type Appearance = "light" | "dark" | "contrast" | "warm";

const appearanceLabels: Record<Appearance, string> = {
  light: "Claro sereno",
  dark: "Oscuro",
  contrast: "Alto contraste",
  warm: "Cálido",
};

type ThemeSelectorProps = {
  location: "sidebar" | "toolbar";
};

export function ThemeSelector({ location }: ThemeSelectorProps) {
  const [appearance, setAppearance] = useState<Appearance>("light");
  const [storageError, setStorageError] = useState(false);

  useEffect(() => {
    const storedAppearance = document.documentElement.dataset.theme;
    if (storedAppearance === "dark" || storedAppearance === "contrast" || storedAppearance === "warm") {
      setAppearance(storedAppearance);
    }
  }, []);

  function changeAppearance(value: string) {
    if (value !== "light" && value !== "dark" && value !== "contrast" && value !== "warm") return;
    setAppearance(value);
    document.documentElement.setAttribute("data-theme", value);
    try {
      localStorage.setItem("socios-theme", value);
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }

  return (
    <label className={`appearance-control appearance-control-${location}`}>
      {location === "sidebar" && <Palette size={17} aria-hidden="true" />}
      <span className={location === "toolbar" ? "visually-hidden" : undefined}>Estilo visual</span>
      <select
        aria-label="Estilo visual"
        value={appearance}
        onChange={(event) => changeAppearance(event.target.value)}
      >
        {(Object.keys(appearanceLabels) as Appearance[]).map((theme) => (
          <option value={theme} key={theme}>{appearanceLabels[theme]}</option>
        ))}
      </select>
      {storageError && <span className="appearance-error" role="alert">No se pudo guardar la preferencia.</span>}
    </label>
  );
}
