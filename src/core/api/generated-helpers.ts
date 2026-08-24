/** 带有 data 属性的标准数据信封接口。 */
export interface DataEnvelope<T> {
  data: T
}

/**
 * 从生成的 API 响应信封中解包提取 `data` 业务载荷。
 *
 * @param envelope 包含 `data` 字段的响应对象
 */
export function unwrapData<T>(envelope: DataEnvelope<T>): T {
  return envelope.data
}
