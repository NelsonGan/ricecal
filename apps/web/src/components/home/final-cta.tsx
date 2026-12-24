import { StoreButtons } from "@/components/store-buttons";

/** Where `/download` sends a device it cannot place: both badges, side by side. */
export function FinalCta() {
  return (
    <section className="section scroll-mt-0 pb-20 md:pb-32" id="get">
      <div className="wrap flex flex-col gap-7 md:flex-row md:items-end md:justify-between">
        <div>
          <h2>Get RiceCal</h2>
          <p className="mt-3 text-[19px] text-soft md:text-[21px]">
            Free on iPhone and Android.
          </p>
        </div>
        <StoreButtons placement="final-cta" />
      </div>
    </section>
  );
}
