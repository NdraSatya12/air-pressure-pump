from physics.constants import FLUIDS   # tambahkan

def get_fluid(sim):
    if sim.fluid == "custom":
        return sim.custom_rho or 1000.0, sim.custom_mu or 0.001
    props = FLUIDS.get(sim.fluid, FLUIDS["water"])
    return props["rho"], props["mu"]