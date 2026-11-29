import Link from "next/link";
import { ALL_STUDIO_THEMES, type StudioTheme } from "@/lib/theme-registry";
import { themeFitsIndustry } from "@/lib/theme-studio";
import type { StoreSetup } from "@/lib/store-setup";

type Props = {
  profile: StoreSetup | null;
  disabled: boolean;
  onChange: (themeId: string) => void;
};

function renderOption(theme: StudioTheme) {
  const label = theme.premium ? " · Premium preview" :
    theme.reviewOnly ? " · Preview" : " · Free";
  return <option key={theme.id} value={theme.id}>{theme.name}{label}</option>;
}

export default function StoreThemePicker({ profile, disabled, onChange }: Props) {
  const industry = profile?.industry;
  const recommendations = industry && industry !== "Other"
    ? ALL_STUDIO_THEMES.filter(theme => themeFitsIndustry(theme, industry))
    : [];
  const remaining = ALL_STUDIO_THEMES.filter(theme => !recommendations.includes(theme));
  const gallery = industry ? { pathname: "/admin/themes", query: { industry } } : "/admin/themes";

  return (
    <>
      <label className="block">
        Theme preference
        <select className="my-3 block min-h-11 w-full rounded border p-2"
          value={profile?.themeId ?? ""}
          disabled={!profile || disabled}
          onChange={event => onChange(event.target.value)}>
          <option value="">Default Store · Starting design</option>
          {recommendations.length > 0 && <optgroup label={`Recommended for ${industry}`}>
            {recommendations.map(renderOption)}
          </optgroup>}
          {remaining.length > 0 && <optgroup label={recommendations.length ? "Other templates" : "All templates"}>
            {remaining.map(renderOption)}
          </optgroup>}
        </select>
      </label>
      <div className="flex flex-wrap gap-5">
        <Link className="underline" href={gallery}>Browse templates by industry</Link>
        {profile?.themeId ? <>
          <Link className="underline" prefetch={false} href={`/admin/themes/${profile.themeId}?from=setup`}>Open saved design in studio</Link>
          <Link className="underline" href={`/admin/themes/${profile.themeId}/demo`}>Preview saved design</Link>
        </> : <Link className="underline" href="/admin/pilots/default/demo">Preview Default Store</Link>}
      </div>
    </>
  );
}
