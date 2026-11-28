//! The settings a tuning search tries, each varied on its own from a base tuning.

use es_analyse::structure::Tuning;

pub type Setting = Vec<(String, Tuning)>;

pub fn settings(base: &Tuning) -> Vec<Setting> {
    let vary = |name: &'static str, values: &[f64], set: fn(&mut Tuning, f64)| -> Setting {
        values
            .iter()
            .map(|&value| {
                let mut tuning = *base;
                set(&mut tuning, value);
                (format!("{name} {value}"), tuning)
            })
            .collect()
    };
    let kernels: &[&'static [usize]] = &[&[1, 2, 4], &[1, 2, 4, 8], &[1, 4, 8], &[1, 2, 8], &[2, 4, 8]];
    vec![
        vary("threshold", &[0.25, 0.5, 0.75, 1.0], |t, v| t.boundary_threshold = v),
        vary("4-bar multiple", &[0.25, 0.5, 1.0, 1.5], |t, v| t.four_bar_multiple_cost = v),
        vary("32 bars", &[0.0, 0.5, 1.0, 2.0], |t, v| t.thirty_two_bar_cost = v),
        vary("over 32 bars", &[1.0, 2.0, 3.0, 5.0], |t, v| t.over_thirty_two_bar_cost = v),
        vary("odd length", &[2.0, 3.0, 4.0, 6.0], |t, v| t.odd_length_cost = v),
        vary("off lattice", &[0.0, 0.5, 1.0, 2.0], |t, v| t.off_lattice_cost = v),
        vary("timbre", &[0.5, 1.0, 1.5, 2.0], |t, v| t.timbre_weight = v),
        vary("harmony", &[0.5, 1.0, 2.0, 3.0], |t, v| t.harmony_weight = v),
        vary("rhythm", &[0.0, 0.5, 1.0, 2.0], |t, v| t.rhythm_weight = v),
        vary("loudness", &[0.0, 0.5, 1.0, 2.0], |t, v| t.loudness_weight = v),
        vary("drop energy", &[0.4, 0.5, 0.6, 0.65, 0.7, 0.75, 0.8], |t, v| t.drop_energy = v),
        vary("drums alone", &[0.25, 0.5, 0.75, 1.0, 1.5], |t, v| t.drums_alone_line = v),
        vary("longest intro", &[16.0, 24.0, 32.0], |t, v| t.longest_intro = v as usize),
        vary("intro energy", &[0.4, 0.5, 0.6, 0.7], |t, v| t.intro_energy = v),
        kernels
            .iter()
            .map(|&widths| (format!("kernels {widths:?}"), Tuning { kernel_half_widths: widths, ..*base }))
            .collect(),
    ]
}
