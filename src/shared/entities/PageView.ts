import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";

/**
 * Total de visualizações persistido por página.
 * Esta tabela é a fonte de verdade; o Redis guarda apenas o delta pendente.
 *
 * Obs.: os nomes das colunas são definidos explicitamente em snake_case para
 * baterem com as queries SQL cruas usadas pelo worker.
 */
@Entity({ name: "page_views" })
export class PageView {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: "page_id", type: "varchar", length: 255, unique: true })
  pageId!: string;

  // bigint é retornado como string pelo driver do Postgres (evita perda de precisão).
  @Column({ type: "bigint", default: 0 })
  views!: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt!: Date;
}
