import Phaser from "phaser";

export class BootScene extends Phaser.Scene {
  constructor() {
    super("boot");
  }

  create(): void {
    const { width, height } = this.scale;
    this.add
      .text(width / 2, height / 2, "Dihaadi\nBerozgaari se Boss tak", {
        align: "center",
        fontSize: "24px",
        color: "#f4f1de",
      })
      .setOrigin(0.5);
  }
}
